# O que comprar: design

**Para quê:** um grupo fechado (família, casa, amigos) combina compras num lugar só: o que comprar, quando, onde e quem vai.
Aprovado em 23/12/2026.

## O que faz
- **Entrada:** link de convite + nome, sem senha (login anônimo do Supabase). Um aparelho participa de um grupo.
- **Início:** próximas compras por data; a mais próxima em destaque.
- **Compra:** nome, data, local (busca no mapa ou texto livre), responsável (membro ou "a definir"), itens com quantidade, "Eu vou comprar", "Como chegar" (Google Maps), concluir.
- **Tempo real** entre membros; sem internet, a última versão fica disponível só para leitura.
- **Permissões:** todos criam e editam. Só quem criou o grupo troca o convite e remove pessoas (remover também troca o convite).
- **Fora:** preços, divisão de gastos, notificações.

## Abordagens
1. **Site estático + Supabase (escolhida):** cabe no GitHub Pages, com regras de acesso no banco e tempo real pronto.
2. Dados no próprio GitHub: exigiria conta e token de cada pessoa, sem tempo real.
3. Firebase: equivalente, mas o Supabase já está conectado.

## Decisões de quem construiu
- JavaScript puro, sem etapa de build; bibliotecas fixadas em `vendor/`.
- `members` é a pessoa e `devices` é o aparelho. Um código de uso único (15 min) liga outro aparelho à mesma pessoa. Isso é necessário no iPhone, onde o app instalado não compartilha dados com o Safari.
- Mapa: Leaflet + OpenStreetMap; busca: Photon.
- Visual: etiqueta de preço de supermercado. A data ocupa o lugar do preço. Berinjela, maracujá, couve; Bricolage Grotesque.
