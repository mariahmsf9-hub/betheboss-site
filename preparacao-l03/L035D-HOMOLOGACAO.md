# L03.5-D · Rotas HTTPS de autenticação

O Worker `betheboss-auth-homologacao` atende exclusivamente `auth-preview.bethebossapp.com.br` e o projeto `hmpahntzlqtegfhqmgbq`. O pacote de assets contém o HTML, CSS e JavaScript de autenticação e a logo original da L03.4-G. A landing continua servida pelo Worker anterior.

Teste os cinco caminhos públicos `/auth`, `/auth/confirmacao`, `/auth/recuperacao`, `/auth/alteracao-email` e `/auth/convite`. Sem prova no fragmento, o formulário deve manter os controles de confirmação indisponíveis. A configuração da página usa exclusivamente chave publicável, nunca uma chave administrativa.

A suíte `test-auth-https.ps1` usa a sessão do Supabase CLI, ref fixo de homologação e destinatários sintéticos `example.invalid`. Nenhum e-mail real é disparado pelo teste. O navegador envia provas em requisições autenticadas ao Auth e o verificador final confirma login com os dados alterados. As fixtures de Auth são removidas depois. Use `-Android` apenas com o APK de teste instalado, Chrome no emulador e o depurador local disponível. O host de testes é fixo no código.

## Integração aprovada para produção

Use uma vinculação de rotas dedicada para `bethebossapp.com.br/auth` e `bethebossapp.com.br/auth/*`. Configure o projeto de produção apenas depois do aceite. Reaproveite a logo de `comercial-media/logo-oficial.png` da base `1ec628d`; inclua-a no pacote de assets do Worker de Auth, pois o Worker público anterior não expõe esse arquivo no caminho equivalente. Use `html_handling=none`, `run_worker_first=true` e o binding `ASSETS`. Preserve a regra de `www` e o Worker da landing. A L03.5-C contém os templates e o procedimento detalhado de ativação.

## Rollback

1. Na Cloudflare, retire apenas o Custom Domain `auth-preview.bethebossapp.com.br` do Worker `betheboss-auth-homologacao`. A API criou o registro gerenciado junto da vinculação. Verifique a remoção do DNS correspondente antes de remover a função dedicada. Se desejar preservar a restauração rápida, mantenha a versão da função e retire somente o vínculo.
2. Nenhuma configuração de Auth do Supabase foi aplicada. O projeto público e o Worker de produção não precisam ser revertidos. As contas do ensaio são sintéticas e removidas pelo script.
3. O APK de debug não é um artefato comercial. Para retornar ao ponto anterior do código, mantenha os commits L03.5-C e deixe de usar os patches L03.5-D. No emulador isolado, finalize apenas a instância de teste após a validação.
4. A mensagem de teste SMTP já entregue não pode ser recolhida. Não reenvie. Preserve a chave dedicada. Caso o teste precise de auditoria, consulte o identificador em `SMTP.json`.
