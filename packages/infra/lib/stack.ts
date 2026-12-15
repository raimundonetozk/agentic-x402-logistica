import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Aws,
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
  aws_apigatewayv2 as apigw,
  aws_apigatewayv2_integrations as apigwInt,
  aws_budgets as budgets,
  aws_cloudfront as cloudfront,
  aws_cloudfront_origins as origins,
  aws_cognito as cognito,
  aws_dynamodb as dynamodb,
  aws_iam as iam,
  aws_kms as kms,
  aws_lambda as lambda,
  aws_lambda_nodejs as nodejs,
  aws_logs as logs,
  aws_s3 as s3,
  aws_s3_deployment as s3deploy,
} from "aws-cdk-lib";
import type { Construct } from "constructs";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(here, "../../..");

const ESM_BANNER = "import{createRequire as __cr}from'module';const require=__cr(import.meta.url);";

export interface LogisticaX402Props extends StackProps {
  sellerPayTo: string;
  facilitatorUrl: string;
  defaultBudgetUsdc: string;
  maxBudgetUsdc: string;
  bedrockModelId: string;
  alertEmail?: string;
  monthlyBudgetUsd: number;
  /**
   * Onde o frontend fica hospedado.
   * - "local" (padrão): o site NÃO é hospedado; roda no computador (`npm run dev:web`) apontando para a
   *   API implantada. Menos recursos, nada de CloudFront/S3.
   * - "lambda": uma Lambda serve o site pelo mesmo API Gateway (sem CloudFront nem S3).
   * - "cloudfront": S3 privado + CloudFront (a SCP da conta do desafio bloqueia).
   */
  webHosting: "local" | "lambda" | "cloudfront";
}

export class LogisticaX402Stack extends Stack {
  constructor(scope: Construct, id: string, props: LogisticaX402Props) {
    super(scope, id, props);

    const fn = (name: string, entry: string, extra: Partial<nodejs.NodejsFunctionProps>) =>
      new nodejs.NodejsFunction(this, name, {
        entry: path.join(REPO_ROOT, entry),
        handler: "handler",
        projectRoot: REPO_ROOT,
        depsLockFilePath: path.join(REPO_ROOT, "package-lock.json"),
        runtime: lambda.Runtime.NODEJS_22_X,
        architecture: lambda.Architecture.ARM_64,
        memorySize: 256,
        timeout: Duration.seconds(20),
        retryAttempts: 0, // nunca reexecutar sozinho uma tarefa que pode gastar dinheiro
        logGroup: new logs.LogGroup(this, `${name}Logs`, { retention: logs.RetentionDays.ONE_WEEK, removalPolicy: RemovalPolicy.DESTROY }),
        bundling: {
          format: nodejs.OutputFormat.ESM,
          target: "node22",
          mainFields: ["module", "main"],
          banner: ESM_BANNER,
          externalModules: [], // empacota o SDK: versões determinísticas
        },
        ...extra,
      });

    /* ------------------------------ dados ------------------------------ */
    const table = new dynamodb.Table(this, "Tasks", {
      partitionKey: { name: "taskId", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    table.addGlobalSecondaryIndex({
      indexName: "byOwner",
      partitionKey: { name: "ownerSub", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "createdAt", type: dynamodb.AttributeType.STRING },
    });

    /* ------------------- login: Cognito só por convite ------------------- */
    const userPool = new cognito.UserPool(this, "Users", {
      selfSignUpEnabled: false, // cadastro público DESABILITADO
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: { email: { required: true, mutable: false } },
      passwordPolicy: { minLength: 12, requireLowercase: true, requireUppercase: true, requireDigits: true, requireSymbols: false },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const userPoolClient = userPool.addClient("Web", {
      generateSecret: false,
      authFlows: { userSrp: true, userPassword: true }, // SRP no navegador; USER_PASSWORD para obter token via CLI
      preventUserExistenceErrors: true,
      enableTokenRevocation: true,
      accessTokenValidity: Duration.hours(1),
      idTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(7),
    });

    /* ----------------------- carteira: role + KMS ------------------------ */
    // Role de pagamento com nome fixo e conhecido: é a ÚNICA autorizada a assinar.
    const paymentRole = new iam.Role(this, "PaymentRole", {
      roleName: "x402-logistica-payment-role",
      assumedBy: new iam.ServicePrincipal("lambda.amazonaws.com"),
      managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName("service-role/AWSLambdaBasicExecutionRole")],
    });

    const walletKey = new kms.Key(this, "BuyerWalletKey", {
      description: "Carteira do buyer x402 (secp256k1). A chave privada nunca sai do KMS.",
      keySpec: kms.KeySpec.ECC_SECG_P256K1,
      keyUsage: kms.KeyUsage.SIGN_VERIFY,
      removalPolicy: RemovalPolicy.DESTROY,
      pendingWindow: Duration.days(7),
      policy: new iam.PolicyDocument({
        statements: [
          // Administração e leitura da chave pública (para ver o endereço) — SEM kms:Sign.
          new iam.PolicyStatement({
            sid: "AdministracaoSemAssinar",
            effect: iam.Effect.ALLOW,
            principals: [new iam.AccountRootPrincipal()],
            actions: [
              "kms:Create*", "kms:Describe*", "kms:Enable*", "kms:List*", "kms:Put*", "kms:Update*", "kms:Revoke*",
              "kms:Disable*", "kms:Get*", "kms:Delete*", "kms:TagResource", "kms:UntagResource",
              "kms:ScheduleKeyDeletion", "kms:CancelKeyDeletion",
            ],
            resources: ["*"],
          }),
          // Assinar: somente a role de pagamento.
          new iam.PolicyStatement({
            sid: "AssinarSomenteRoleDePagamento",
            effect: iam.Effect.ALLOW,
            principals: [new iam.ArnPrincipal(paymentRole.roleArn)],
            actions: ["kms:Sign", "kms:GetPublicKey", "kms:DescribeKey"],
            resources: ["*"],
          }),
        ],
      }),
    });

    /* ------------------------------ seller ------------------------------ */
    const sellerFn = fn("SellerFn", "packages/seller/src/lambda.ts", {
      environment: { PAY_TO: props.sellerPayTo, FACILITATOR_URL: props.facilitatorUrl },
    });
    const throttle = { rateLimit: 5, burstLimit: 10 }; // protege o orçamento da conta
    const sellerApi = new apigw.HttpApi(this, "SellerApi", {
      apiName: "x402-logistica-seller",
      createDefaultStage: false,
      defaultIntegration: new apigwInt.HttpLambdaIntegration("SellerIntegration", sellerFn),
    });
    new apigw.HttpStage(this, "SellerStage", { httpApi: sellerApi, autoDeploy: true, throttle });

    /* ------------------------ buyer: worker de pagamento ------------------------ */
    const workerFn = fn("PaymentWorkerFn", "packages/buyer/src/lambda-worker.ts", {
      role: paymentRole,
      memorySize: 512,
      timeout: Duration.seconds(120),
      environment: {
        TABLE_NAME: table.tableName,
        KMS_KEY_ID: walletKey.keyId,
        SELLER_URL: sellerApi.apiEndpoint,
        SELLER_PAY_TO: props.sellerPayTo,
        BEDROCK_MODEL_ID: props.bedrockModelId,
        BEDROCK_REGION: this.region,
      },
    });
    table.grantReadWriteData(paymentRole);
    paymentRole.addToPolicy(
      new iam.PolicyStatement({ sid: "InferenciaBedrock", actions: ["bedrock:InvokeModel"], resources: ["*"] }),
    );

    /* ------------------------ buyer: API autenticada ------------------------ */
    const buyerFn = fn("BuyerApiFn", "packages/buyer/src/lambda-api.ts", {
      environment: {
        USER_POOL_ID: userPool.userPoolId,
        USER_POOL_CLIENT_ID: userPoolClient.userPoolClientId,
        TABLE_NAME: table.tableName,
        WORKER_FUNCTION_NAME: workerFn.functionName,
        DEFAULT_BUDGET_USDC: props.defaultBudgetUsdc,
        MAX_BUDGET_USDC: props.maxBudgetUsdc,
      },
    });
    table.grantReadWriteData(buyerFn);
    workerFn.grantInvoke(buyerFn); // a API só INVOCA o worker; não tem acesso ao KMS

    /* ------------------------------ frontend ------------------------------ */
    let buyerApi: apigw.HttpApi;
    let webUrl: string;

    if (props.webHosting === "cloudfront") {
      const siteBucket = new s3.Bucket(this, "SiteBucket", {
        blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
        encryption: s3.BucketEncryption.S3_MANAGED,
        enforceSSL: true,
        removalPolicy: RemovalPolicy.DESTROY,
        autoDeleteObjects: true,
      });
      const siteOrigin = origins.S3BucketOrigin.withOriginAccessControl(siteBucket);
      const distribution = new cloudfront.Distribution(this, "Cdn", {
        defaultRootObject: "index.html",
        priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
        defaultBehavior: {
          origin: siteOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        },
        additionalBehaviors: {
          "/config.json": {
            origin: siteOrigin,
            viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
            cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          },
        },
        errorResponses: [
          { httpStatus: 403, responseHttpStatus: 200, responsePagePath: "/index.html", ttl: Duration.seconds(0) },
          { httpStatus: 404, responseHttpStatus: 200, responsePagePath: "/index.html", ttl: Duration.seconds(0) },
        ],
      });

      buyerApi = new apigw.HttpApi(this, "BuyerApi", {
        apiName: "x402-logistica-buyer",
        createDefaultStage: false,
        defaultIntegration: new apigwInt.HttpLambdaIntegration("BuyerIntegration", buyerFn),
        corsPreflight: {
          allowOrigins: [`https://${distribution.distributionDomainName}`],
          allowMethods: [apigw.CorsHttpMethod.GET, apigw.CorsHttpMethod.POST, apigw.CorsHttpMethod.OPTIONS],
          allowHeaders: ["authorization", "content-type"],
          maxAge: Duration.hours(1),
        },
      });
      new apigw.HttpStage(this, "BuyerStage", { httpApi: buyerApi, autoDeploy: true, throttle });

      new s3deploy.BucketDeployment(this, "DeploySite", {
        destinationBucket: siteBucket,
        distribution,
        distributionPaths: ["/*"],
        sources: [
          s3deploy.Source.asset(path.join(REPO_ROOT, "packages/web/dist")),
          // Por último: sobrescreve o config.json de exemplo com os valores reais desta stack.
          s3deploy.Source.jsonData("config.json", {
            region: this.region,
            userPoolId: userPool.userPoolId,
            clientId: userPoolClient.userPoolClientId,
            buyerApiUrl: buyerApi.apiEndpoint,
            sellerUrl: sellerApi.apiEndpoint,
          }),
        ],
      });
      webUrl = `https://${distribution.distributionDomainName}`;
    } else if (props.webHosting === "local") {
      // Site local: só a API do agente; o navegador em localhost:5173 (Vite) é a única origem liberada no CORS.
      buyerApi = new apigw.HttpApi(this, "BuyerApi", {
        apiName: "x402-logistica-buyer",
        createDefaultStage: false,
        defaultIntegration: new apigwInt.HttpLambdaIntegration("BuyerIntegration", buyerFn),
        corsPreflight: {
          allowOrigins: ["http://localhost:5173", "http://127.0.0.1:5173"],
          allowMethods: [apigw.CorsHttpMethod.GET, apigw.CorsHttpMethod.POST, apigw.CorsHttpMethod.OPTIONS],
          allowHeaders: ["authorization", "content-type"],
          maxAge: Duration.hours(1),
        },
      });
      new apigw.HttpStage(this, "BuyerStage", { httpApi: buyerApi, autoDeploy: true, throttle });
      webUrl = "http://localhost:5173 (rode: npm run dev:web)";
    } else {
      // Sem CloudFront/S3: o site é servido por uma Lambda no MESMO API Gateway da API do agente
      // (mesma origem → sem CORS no navegador).
      const webDist = path.join(REPO_ROOT, "packages/web/dist");
      if (!fs.existsSync(path.join(webDist, "index.html"))) {
        throw new Error("Frontend não construído. Rode `npm run build -w @x402-logistica/web` (ou `npm run build`) antes do cdk.");
      }
      const staging = path.join(here, "../.web-asset");
      fs.rmSync(staging, { recursive: true, force: true });
      fs.mkdirSync(staging, { recursive: true });
      fs.copyFileSync(path.join(here, "../web-handler/index.mjs"), path.join(staging, "index.mjs"));
      fs.cpSync(webDist, path.join(staging, "site"), { recursive: true });
      fs.rmSync(path.join(staging, "site/config.json"), { force: true }); // o /config.json é gerado em tempo de execução

      const webFn = new lambda.Function(this, "WebFn", {
        runtime: lambda.Runtime.NODEJS_22_X,
        architecture: lambda.Architecture.ARM_64,
        handler: "index.handler",
        code: lambda.Code.fromAsset(staging),
        memorySize: 256,
        timeout: Duration.seconds(10),
        logGroup: new logs.LogGroup(this, "WebFnLogs", { retention: logs.RetentionDays.ONE_WEEK, removalPolicy: RemovalPolicy.DESTROY }),
        environment: {
          USER_POOL_ID: userPool.userPoolId,
          USER_POOL_CLIENT_ID: userPoolClient.userPoolClientId,
          SELLER_URL: sellerApi.apiEndpoint,
        },
      });

      buyerApi = new apigw.HttpApi(this, "BuyerApi", {
        apiName: "x402-logistica-buyer",
        createDefaultStage: false,
        // Rota padrão = site (GET/HEAD). As rotas da API do agente são listadas explicitamente abaixo.
        defaultIntegration: new apigwInt.HttpLambdaIntegration("WebIntegration", webFn),
        corsPreflight: {
          allowOrigins: ["http://localhost:5173"], // só para `npm run dev -w @x402-logistica/web`
          allowMethods: [apigw.CorsHttpMethod.GET, apigw.CorsHttpMethod.POST, apigw.CorsHttpMethod.OPTIONS],
          allowHeaders: ["authorization", "content-type"],
          maxAge: Duration.hours(1),
        },
      });
      const buyerIntegration = new apigwInt.HttpLambdaIntegration("BuyerIntegration", buyerFn);
      for (const route of ["/health", "/config", "/tasks", "/tasks/{proxy+}"]) {
        buyerApi.addRoutes({ path: route, methods: [apigw.HttpMethod.ANY], integration: buyerIntegration });
      }
      new apigw.HttpStage(this, "BuyerStage", { httpApi: buyerApi, autoDeploy: true, throttle });
      webUrl = buyerApi.apiEndpoint;
    }

    /* ------------------------ alerta de custo (opcional) ------------------------ */
    if (props.alertEmail) {
      new budgets.CfnBudget(this, "MonthlyBudget", {
        budget: {
          budgetName: "x402-logistica-mensal",
          budgetType: "COST",
          timeUnit: "MONTHLY",
          budgetLimit: { amount: props.monthlyBudgetUsd, unit: "USD" },
        },
        notificationsWithSubscribers: [
          { threshold: 50, type: "ACTUAL" },
          { threshold: 80, type: "ACTUAL" },
          { threshold: 100, type: "FORECASTED" },
        ].map((n) => ({
          notification: { notificationType: n.type, comparisonOperator: "GREATER_THAN", threshold: n.threshold, thresholdType: "PERCENTAGE" },
          subscribers: [{ subscriptionType: "EMAIL", address: props.alertEmail! }],
        })),
      });
    }

    /* -------------------------------- saídas -------------------------------- */
    const out = (name: string, value: string, description: string) => new CfnOutput(this, name, { value, description });
    out("WebUrl", webUrl, props.webHosting === "cloudfront" ? "Frontend (CloudFront)" : props.webHosting === "lambda" ? "Frontend (Lambda + API Gateway)" : "Frontend local (Vite)");
    out("BuyerApiUrl", buyerApi.apiEndpoint, "API autenticada do agente (buyer)");
    out("SellerUrl", sellerApi.apiEndpoint, "API vendedora (x402) — rotas pagas e /ofertas gratuito");
    out("UserPoolId", userPool.userPoolId, "Cognito User Pool");
    out("UserPoolClientId", userPoolClient.userPoolClientId, "Cognito App Client");
    out("KmsKeyId", walletKey.keyId, "Chave KMS da carteira do buyer");
    out("PaymentWorkerName", workerFn.functionName, "Lambda de pagamento (única que assina)");
    out("PaymentRoleArn", paymentRole.roleArn, "Role de pagamento");
    out("AccountId", Aws.ACCOUNT_ID, "Conta AWS");
  }
}
