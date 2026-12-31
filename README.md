# O que comprar

App instalável (PWA) para um grupo combinar compras: o que comprar, quando, onde e quem vai.

**Abrir:** https://alexandrerlf.github.io/O-que-comprar/

## Ativação (uma vez)
1. Supabase, projeto `o-que-comprar`: Authentication > Sign In / Providers > **Allow anonymous sign-ins**.
2. GitHub: Settings > Pages > Deploy from a branch > `main`, pasta `/ (root)`.

## Como funciona
- Site estático, sem etapa de build. Dados, login e tempo real no Supabase; regras de acesso em `supabase/migrations/`.
- Mapa do OpenStreetMap; busca de lugares pelo servidor do app (função `buscar-lugar` no Supabase, com o Geoapify). Se o servidor falhar, a busca vai direto no Photon, e o Nominatim fica como reserva (só por toque, pela regra de uso dele).
- A função precisa do segredo `GEOAPIFY_KEY` no Supabase (Edge Functions > Secrets), com uma chave do plano grátis do Geoapify.
- `js/store.js` cuida dos dados, `js/app.js` das telas, `js/util.js` das funções puras.
- Ao incluir um arquivo novo no app, adicione-o à lista em `sw.js`.

## Desenvolver
```sh
python3 -m http.server 8000
node --test tests/util.test.mjs
```
`tests/db.sql` testa as regras de acesso e desfaz tudo no final; o erro `ALL_TESTS_PASSED` indica sucesso.
