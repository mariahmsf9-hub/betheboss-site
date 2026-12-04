# BETHEBOSS L03

## Estado da entrega

O pacote comercial foi implantado somente em homologação. O controle de acesso, o checkout de teste e a oferta permanecem desativados por padrão. A migração é aditiva e mantém a versão 34.6 e o ambiente de produção. A proposta de venda é **R$ 49,90 por 365 dias**, com pagamento único, sem renovação automática e download gratuito. A equivalência de R$ 4,16 por mês ou R$ 0,14 por dia descreve o custo médio do período. O parcelamento e o custo final dependem do checkout.

Os dois arquivos SQL locais foram aplicados como uma única transação pelo MCP de homologação, registrada como `20261204101113_l03_commercial_passes_access_and_releases`. Em homologação, confira esse registro e o catálogo antes de qualquer novo deploy. Reexecutar os arquivos locais após essa aplicação tentaria recriar os objetos. Para um banco vazio autorizado, aplique primeiro a base da L02 e depois os arquivos L03 na ordem registrada no checkpoint.

### Operação Fundadores

1. Confirme a lista individual de até 50 pessoas e o e-mail correspondente à conta verificada.
2. Em homologação, primeiro use o cenário transacional de `supabase/tests/l03_commercial.sql`. Em produção, aguarde autorização expressa para a migração e para a ativação.
3. Por uma sessão administrativa segura, use `commercial_create_founder_invite` com o e-mail e uma data de resgate. Entregue cada código de 64 caracteres somente ao destinatário autorizado. O código exposto na resposta não pode ser recuperado pelo banco. Revogue convites ainda livres com `commercial_void_founder_invite`.
4. O resgate é condicionado à exigência efetiva de passe. Os dias contam ao disponibilizar o acesso. O passe anual adquirido durante o benefício é acrescentado à validade remanescente. A validação usa horário do servidor.

### Produção e autenticação

O projeto de produção `geibmkgqhjrzuarfvlzu` recebeu consultas de leitura. A única conta encontrada está associada ao provedor de e-mail e não tem login registrado, missões concluídas ou saldo competitivo identificado. Sua finalidade permanece sem confirmação. Preserve a conta. Os recursos comerciais foram aplicados exclusivamente ao projeto `hmpahntzlqtegfhqmgbq`.

No Supabase de produção, confira **Authentication → SMTP Settings**, **Email Templates**, **URL Configuration** e as configurações do provedor de e-mail. Informe o remetente e domínio verificados, configure SPF/DKIM conforme o provedor e confira DMARC, cotas e limites. Cadastre apenas URLs de confirmação e recuperação controladas pelo BETHEBOSS. Teste cadastro, confirmação, login e recuperação com uma caixa endereçada autorizada. Confirme entrega, links e retorno ao app Android. Faça o mesmo em homologação com credenciais e redirecionamentos próprios. A capacidade para 50 fundadores depende da cota e dos limites por hora efetivamente contratados.

### Mercado Pago

`checkout/mercado-pago.mjs` é um handler de sandbox para Cloudflare Workers. Ele exige homologação, token de teste, identificador da conta coletora, segredo de webhook, URL de sandbox e chaves Supabase segregadas. A rota de checkout recebe unicamente a sessão do usuário verificado e uma chave de idempotência UUID. A preferência usa o preço confirmado pelo servidor. O retorno da página deve consultar o status autenticado e apresentar uma mensagem de processamento.

A notificação assinada é validada e acompanhada de consulta à API oficial. O servidor valida referência, coletor, oferta, moeda, valor e estado. O banco aplica o passe ou a revogação de forma idempotente. Eventos duplicados e antigos são tratados no banco. Um erro transitório pede reentrega. Antes da abertura, implante reconciliação periódica de intenções pendentes com cursor e backoff, reutilize a preferência de checkout de cada intenção e dê à operação um caminho de restituição para cobranças externas duplicadas. O bloqueio de um segundo passe no Supabase não estorna uma cobrança no provedor. Faça teste real de sandbox com Pix, cartão, notificação, estorno e contestação. Confira na conta comercial o valor mínimo por parcela, exigibilidade de juros, taxas, prazo de recebimento e total. Até 12 parcelas é um teto solicitado no checkout, sujeito à oferta apresentada ao cliente. [Webhooks Checkout Pro](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/payment-notifications)

### Google Play

Confirme em **Monetização → Produtos → Assinaturas** a disponibilidade de plano base pré-pago anual no Brasil e a regra de duração da oferta antes de prometer equivalência exata a 365 dias. A base da integração é um identificador opaco e estável, ligado à conta autenticada, enviado durante o fluxo Billing. No servidor, consulte `purchases.subscriptionsv2.get` e a ordem oficial para conferir produto, plano, vínculo, valor, validade e ambiente. `checkout/google-play.mjs` contém o contrato de validação com respostas simuladas. O cliente Billing, a aquisição OAuth, o vínculo do token, a conciliação da validade e o reconhecimento ainda precisam ser integrados. Persista a compra com unicidade antes do reconhecimento e repita o reconhecimento dentro do prazo da Play. Valide RTDN e Voided Purchases para restituições e revogações, e confirme restauração com uma conta de licença. O app Play deve oferecer cobrança Play e permitir que quem comprou pelo site use o passe existente. Mantenha a compra externa fora desse app. [Ciclo de vida do Play Billing](https://developer.android.com/google/play/billing/lifecycle/subscriptions) · [Política de pagamentos](https://support.google.com/googleplay/android-developer/answer/10281818)

### Assinatura e atualizações

Preserve `com.mycompany.betheboss` e uma sequência única de versionCodes entre os canais. Na primeira publicação, confirme com o proprietário a estratégia de fornecer à Play uma chave de assinatura do app que também possa ser utilizada no APK direto. A chave de upload do AAB é separada. Guarde cópias criptografadas da chave oficial em dois locais independentes, senhas em cofre e faça teste de recuperação. O certificado debug dos betas impede atualização direta para a assinatura comercial. Verifique a identidade da organização e o registro do package no painel de verificação de desenvolvedor Android para distribuição no Brasil. [Play App Signing](https://developer.android.com/studio/publish/app-signing) · [Verificação de desenvolvedores Android](https://developer.android.com/developer-verification/guides?hl=pt-BR)

Use a receita de ambientes da L02 e mantenha um marcador imutável de canal em cada build. `commercial_latest_release` fornece metadados separados por canal, versão mínima, notas, estado e data de publicação. No canal direto, publique sob endereço oficial HTTPS e nomes imutáveis. `Verify-DirectApk.ps1` é a conferência pré-publicação de SHA-256, certificado, package, versionCode e ABI ARM64. A implementação Android ainda precisa verificar, depois do download, o hash do manifesto e o certificado comparado a uma âncora embutida e à assinatura instalada, e encaminhar ao instalador com confirmação. O canal Play deve usar o mecanismo de atualização dessa plataforma. Em caso de regressão, retire a publicação do manifesto e mantenha disponível uma versão corrigida com versionCode superior. O R2 Standard é uma opção de armazenamento com franquia e cobrança por uso acima dela. [Preços Cloudflare R2](https://developers.cloudflare.com/r2/pricing/)

### Expiração, privacidade e consumidor

O gate usa autorização de servidor e mantém login e leituras de conta independentes. Os registros existentes de progresso e recompensa permanecem. A configuração preparada aplica a data de corte na gravação de atividade e recompensa, inclusive com sessão iniciada antes do fim do passe. Antes de ligar o gate em produção, valide a comunicação e o comportamento offline do cliente e confirme a política de tratamento dessas sessões. A expiração não retira pontos do ranking ou altera o motor de ligas.

Em caso de regressão na aplicação, mantenha checkout e exigência de passe desativados em homologação por `commercial_configure(false, false, false, 4990)`, usando a conta administrativa autorizada para essa configuração ou uma sessão de manutenção com o papel apropriado. Suspenda a rota isolada do checkout antes de qualquer correção. Preserve ordens, recibos, passes e trilha de auditoria. Faça recuperação de banco ou rollback de migração separadamente após backup e revisão dos dados; a desativação é a primeira contenção.

Antes do lançamento, valide exclusão autenticada dentro do app e uma URL pública de solicitação; dê ao cliente, inclusive com passe expirado, acesso a suporte, histórico e pedido de reembolso. Defina com revisão jurídica a retenção fiscal e de auditoria aplicável, minimização de dados físicos e telemetria, melhor interesse de titulares de 16 e 17 anos e fluxos de arrependimento, cancelamento e devolução pelo canal correspondente. [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm) · [CDC](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm) · [Exclusão de conta na Google Play](https://support.google.com/googleplay/android-developer/answer/13327111)

### Site e medição

A branch local `agent-l03-arquitetura-comercial` preserva a página e as mídias publicadas. A arquitetura prevê cadastro/login, oferta, resgate, retorno, conta e validade, histórico, instalação, suporte e direitos do consumidor. Hospede checkout e recebimento de eventos no servidor e use tokens privados somente no cofre do provedor. Para Meta Pixel e Conversions API, vincule a compra a um único identificador de evento emitido no servidor a partir da compra confirmada e deduplique entre servidor e navegador. UTM é restrito a atribuição consentida. Nenhum evento leva GPS, imagens, atividade física, avaliações, sexo, idade ou dados de saúde. Manychat, Instagram e Meta Ads permanecem planejados.

### Roteiro posterior

**OPERAÇÃO RECRUTA — 8 DIAS DE EVOLUÇÃO** permanece no roadmap como jornada opcional. Uma futura medalha ou cosmético depende de escopo separado. A participação não condiciona acesso adquirido, cancelamento ou reembolso.
