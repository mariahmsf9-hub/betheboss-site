# Prévia do checkout BETHEBOSS

`orders-preview.mjs` é um ponto de integração para um Worker de prévia autenticado. A página pública atual continua com seu próprio deploy. Antes de instalar o Worker da prévia, confirme o deploy da Edge Function de homologação e habilite apenas o ambiente de teste. Configure `BTB_CHECKOUT_PREVIEW=true`, `BTB_CHECKOUT_PREVIEW_ORIGIN` com a origem HTTPS completa da prévia e `SUPABASE_PUBLISHABLE_KEY` com a chave publicável de homologação. Restrinja a prévia aos testadores autorizados. O módulo bloqueia a origem do site oficial.

- `POST /api/l03/checkout/orders` recebe um JWT de sessão Supabase e o cabeçalho `Idempotency-Key` com UUID. Gere uma chave por tentativa e reutilize-a após falhas da mesma tentativa. Abra o `checkout_url` devolvido pelo Worker. A promoção de acesso ocorre somente pelo processamento de pagamento no servidor.
- `POST /api/l03/checkout/status` recebe a mesma autenticação. Use após o retorno do checkout ou em consulta manual. Ele devolve o estado do último pagamento e do passe da conta. O último pagamento pode pertencer a outra tentativa; o frontend deve apresentar esses campos como status da conta.
- Execute `node --test orders-preview.test.mjs` para verificar requisições rejeitadas, idempotência encaminhada, link de sandbox e retorno somente por consulta.
