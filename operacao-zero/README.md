# Operação Zero

A prévia roda só no Windows local, na porta 4302, conectada ao Supabase de homologação `hmpahntzlqtegfhqmgbq`. Use endereços fictícios terminados em `@example.invalid`. Nenhum e-mail é enviado pelo ambiente local.

## Acesso e fluxo

1. Execute `Abrir-Previa.cmd` na pasta de entrega e acesse `http://127.0.0.1:4302/alistamento` ou `http://127.0.0.1:4302/admin`.
2. Para a Central de Comando, abra `Abrir-Credencial-Homologacao.cmd` no Windows original. Entre com a conta exibida localmente. No primeiro acesso, adicione a chave exibida a um autenticador TOTP e informe o código de seis dígitos.
3. Selecione as solicitações e clique em **Autorizar no Supabase**. O cadastro manual cria uma solicitação pendente, igual à fila do site.
4. Antes de exportar, copie **a lista completa** de e-mails já cadastrados na mesma lista da faixa fechada da Play Console. Cole-a em **Exportar CSV da Google Play** e baixe o CSV. Marque a opção de lista nova somente quando o destino estiver vazio. O CSV tem um e-mail por linha, sem cabeçalho, vírgulas ou BOM. A importação substitui a lista de destino.
5. Importe na lista correta do teste fechado. Confira os endereços e só então clique em **Confirmar inclusão na Play**. O painel não consulta adesão, instalação ou participação na Play Console.
6. O botão **Enviar autorização** só fica disponível após as duas confirmações. No ambiente local, o envio permanece indisponível. Em ambiente habilitado, o Resend recebe uma chave idempotente por solicitação. O painel registra a aceitação pelo provedor. Um envio incerto com mais de 23 horas fica reservado para conciliação administrativa.

## Indicadores

Datas e horários usam America/Bahia. O painel consulta Auth, a lista de autorização, os planos iniciais, atividades finalizadas e missões com conclusão registrada. Contas cadastradas como operadoras da Central ficam fora das contagens de contas. A avaliação concluída usa a criação do primeiro plano como marco. O total de contas é independente do filtro.

Visitas e cliques são contagens de sessões por dia, com ID aleatório de aba. O formulário conta solicitações únicas por e-mail. O painel não atribui cadastros aos cliques. O banco guarda um identificador derivado e rotativo para limitar requisições. O IP bruto, o referenciador e o User-Agent não são gravados pela Central. A limpeza oportunista remove eventos antigos e os limitadores temporários. O painel atualiza a cada 90 segundos se estiver visível e sem seleção ativa.

## Antes de publicar

- Aprovar o layout, o fluxo e a finalidade e retenção dos dados do formulário na política de privacidade. O arquivo opcional `BETHEBOSS-ALISTAMENTO.png` não estava disponível. A prévia usa a arte de operadores já aprovada.
- No projeto explicitamente autorizado para lançamento, confirmar a lista e o hook de cadastro existentes, aplicar somente as migrations desta pasta e registrar o UUID da conta administrativa dedicada em `btb_zero.operators`. Revisar e habilitar MFA no projeto, se necessário. Não reutilizar a conta sintética de homologação.
- No Worker, configurar as variáveis `BTB_ZERO_ENABLED`, `BTB_ZERO_HOST`, `BTB_ZERO_URL`, `BTB_ZERO_PUBLIC_KEY` e `BTB_ZERO_RESEND_FROM`. Configurar como secrets `BTB_ZERO_SERVER_KEY`, `BTB_ZERO_RATE_SECRET` e `BTB_ZERO_RESEND_KEY`. Turnstile e Google Groups estão adiados. A proteção do formulário usa limite por origem, validação no servidor, campo-isca, tamanho de requisição e deduplicação. Manter um limite de taxa no Worker ou na zona disponível se houver abuso distribuído.
- O pacote é gerado por `node operacao-zero/montar-candidato.mjs <nova-pasta>`. Ele não publica. O modelo Wrangler parte com a Central desativada. Conservar configuração de domínio, outras rotas, bindings de Auth, variáveis e secrets da versão ativa. Registrar o agendamento diário `15 6 * * *` (03h15 em Bahia) e verificar sua primeira execução. O RPC de retenção continua disponível mesmo com a Central temporariamente pausada.
- Use `BTB_ZERO_ENABLED=admin` para validação privada com a página pública e o formulário fechados. A sinalização temporária e todas as rotas da Central podem ser desativadas com `BTB_ZERO_ENABLED=false`. O rollback do Worker não exige remover dados, listas ou autorizações no banco.
