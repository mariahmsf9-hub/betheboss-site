# BETHEBOSS · L03.7-A · Publicação e rollback

## Antes da publicação

1. Usar a arte original da prévia L03.4-G, conforme autorização do proprietário. Antes da imagem, o aviso esclarece que o parcelamento ilustrado ainda não foi homologado e que as condições dependem da disponibilidade no lançamento. Os controles comerciais seguem informativos.
2. Ler CHECKPOINT-PUBLICO.json e conferir novamente o deployment efetivo de betheboss-site. O último deployment visto foi bdd4873b-530a-4ced-ba68-d3b8833feeb3, versão c38d12e2-b5b8-49ea-9a28-192db16466cf a 100%. Se o ativo tiver mudado, capturar novo backup antes de publicar.
3. Usar o Worker betheboss-site e manter os vínculos existentes. Não mexer no Worker betheboss-www-redirect nem no subdomínio de homologação. O script build-publicacao.mjs monta um diretório limpo por allowlist. Ele não faz upload. Não usar a raiz do repositório como pasta pública.
4. O candidato contém as cinco rotas de autenticação. A chave publicável de produção não está no pacote. O endpoint de configuração fica indisponível até configurar as variáveis no Worker. Manter essa opção fechada enquanto o projeto Supabase aceita signup pela API e os bloqueios jurídicos permanecem. Não adicionar formulário, proxy de cadastro ou botão de criação de conta.
5. Na L03.5-E, usar apenas o projeto geibmkgqhjrzuarfvlzu e a chave publicável, nunca service_role. O projeto atualmente declara Site URL http://localhost:3000, Redirect URLs vazias e SMTP personalizado desativado. O ajuste futuro deve usar https://bethebossapp.com.br/auth como Site URL e allowlist exata de /auth/confirmacao, /auth/recuperacao, /auth/alteracao-email e /auth/convite. Os modelos da L03.5-C e a chave SMTP dedicada da L03.5-B já estão preparados.
6. Após autorização, publicar a versão aprovada e verificar novamente o Worker ativo, domínio oficial, preservação de caminho e parâmetros em www, cinco rotas de autenticação, arte corrigida, compras desativadas, ausência do Pixel e ausência de credenciais privilegiadas. Sem validar o domínio público, tratar a publicação como não concluída.

## Rollback

- Na Cloudflare, abra Workers & Pages → betheboss-site → Deployments e selecione Rollback para a versão `c38d12e2-b5b8-49ea-9a28-192db16466cf`, ou a nova versão de base documentada se o ativo mudar antes da publicação.
- Equivalente autenticado no Wrangler: `npx wrangler rollback c38d12e2-b5b8-49ea-9a28-192db16466cf --name betheboss-site --message "Rollback L03.7-A"`.
- Verifique que a versão de base voltou a 100%, que o domínio oficial e o endereço workers.dev retornam 200 e que www preserva caminho e parâmetros. Compare o HTML público com BASELINE-PUBLICA.html ou seu SHA-256. Nenhuma mudança de DNS ou de autenticação faz parte desse rollback.

[Rollback de versões do Cloudflare Workers](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
