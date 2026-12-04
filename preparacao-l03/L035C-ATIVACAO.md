# L03.5-C · Ativação dos links de autenticação

A rota própria das páginas de autenticação fica em `/auth`. O Worker da landing continua responsável pelas demais rotas. O formulário deve receber o host de homologação e a chave publicável desse projeto, ou o host e a chave publicável de produção. O código recusa misturas. O Worker `auth/worker.mjs` exige binding `ASSETS` com `auth/index.html`, `auth/auth.css`, `auth/auth.mjs` e `comercial-media/logo-oficial.png` (logo original). Configure a execução antes dos assets nas rotas `/auth` e `/auth/*` e sirva apenas essas rotas pelo novo Worker. Valide o certificado e a resposta para cada rota antes de vincular ao Supabase.

## Parâmetros a aplicar após homologação

| Ambiente | Site URL | Supabase |
| --- | --- | --- |
| Produção | `https://bethebossapp.com.br/auth` | `geibmkgqhjrzuarfvlzu` |
| Homologação publicada, proposta | `https://auth-preview.bethebossapp.com.br/auth` | `hmpahntzlqtegfhqmgbq` |

O hostname de homologação acima é uma proposta de configuração. No Worker, configure `BTB_AUTH_STAGING_HOST=auth-preview.bethebossapp.com.br` apenas para esse ambiente, `BTB_AUTH_SUPABASE_URL` e `BTB_AUTH_PUBLISHABLE_KEY` para o projeto correspondente. Use a Site URL sem barra final, pois os modelos anexam uma rota iniciada por `/`. A allowlist deve conter as quatro URLs HTTPS exatas de cada origem, sem curingas: `/auth/confirmacao`, `/auth/recuperacao`, `/auth/alteracao-email` e `/auth/convite`. Mantenha redirecionamentos legados expressamente necessários ao mesmo projeto durante a transição.

| Fluxo | Tipo enviado ao Supabase | Resultado esperado |
| --- | --- | --- |
| Cadastro | `signup` | Confirmação e orientação para entrar no app |
| Recuperação | `recovery` | Sessão de uso temporário permite definir nova senha |
| Alteração de e-mail | `email_change` | Primeiro link orienta confirmar o outro endereço. A confirmação final informa o novo e-mail como credencial de entrada. |
| Convite Auth | `invite` | Sessão de uso temporário permite definir senha inicial. O convite Auth não concede passe ou recompensa. |

Os quatro modelos em `auth-email/` têm o HTML aprovado da L03.5. A única modificação é no href para usar `{{ .SiteURL }}/<fluxo>#token_hash={{ .TokenHash }}`. A prova fica no fragmento, é removida da barra de endereço e só é enviada ao Auth após um clique. O Worker não recebe o fragmento. O retorno ao Android usa um Intent fixo, sem sessão, para `com.betheboss.app`. A atividade receptora aceita apenas `betheboss-commercial://auth/return` e abre a entrada normal do app. Links existentes do APK beta seguem no callback legado.

Ao combinar com L03.6-B, validar o convite com o controle etário ativado. A migration proposta da L03.6-B exige a idade declarada em novos registros de Auth. O processo autorizado de convite precisará fornecer os dados obrigatórios sem contornar essa verificação.

## Sequência de ativação e rollback

1. Preparar o host separado de homologação. Testar as quatro rotas, headers, certificado e App Intent com o candidato comercial no Android. Fazer um login após redefinição, validar expiração, reutilização, confirmação dupla de e-mail e ausência de acesso em ambiente incorreto.
2. Capturar o estado atual de Auth imediatamente antes de qualquer alteração futura. A L03.5-B já guarda uma referência DPAPI de produção. Revalidar o estado do Resend e reaproveitar a chave exclusiva do SMTP existente. Manter rastreamento de e-mail desativado.
3. Somente após aprovação do ambiente de homologação, disponibilizar o Worker de autenticação dedicado ao caminho `/auth` de produção. A landing segue com o Worker existente. Repetir as verificações de HTTPS e links sem vincular à branch publicada.
4. Quando autorizado, aplicar as URLs exatas e os quatro modelos em Auth do projeto de produção e validar os destinos. Configurar o aplicativo comercial com `--dart-define=BTB_AUTH_WEB_ENABLED=true`. Para builds de homologação, definir também `BTB_AUTH_STAGING_ORIGIN` com a origem HTTPS isolada.
5. Ativar SMTP autenticado com noreply@auth.bethebossapp.com.br, nome BETHEBOSS, smtp.resend.com, porta 465, usuário resend e a chave DPAPI dedicada. O endereço de teste depende de autorização. Não usar chave administrativa como senha.
6. Para reverter, restaurar primeiro os campos alterados do Auth e os modelos originais por projeto, manter a rota web pelo prazo de validade dos links já enviados ou orientar a emissão de novos links e só depois retirar as novas rotas. Desativar a flag no build seguinte. Caso se reverta SMTP, preservar a chave até confirmar que o serviço anterior voltou a funcionar. Todos os passos deixam a landing fora da intervenção.

[Templates e variáveis oficiais do Supabase](https://supabase.com/docs/guides/auth/auth-email-templates) · [Allowlist de redirects](https://supabase.com/docs/guides/auth/redirect-urls) · [Android Intent no Chrome](https://developer.chrome.com/docs/android/intents)
