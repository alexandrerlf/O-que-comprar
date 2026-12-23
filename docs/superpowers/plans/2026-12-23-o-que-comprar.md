# O que comprar: plano

**Spec:** `docs/superpowers/specs/2026-12-23-o-que-comprar-design.md`

## Restrições
Sem build; textos em português; só a chave publicável no código; RLS em todas as tabelas; todo texto de usuário é escapado.

## Pontos de atenção
- Pessoa de outro grupo tenta ler ou alterar dados: nada é retornado nem alterado.
- iPhone: app instalado abre sem sessão: a tela de entrada aceita convite ou código do aparelho.
- Atualização de outra pessoa enquanto alguém digita: o texto digitado permanece.
- Nome ou item com HTML: aparece como texto.
- Sem internet: mostra a última versão e avisa ao tentar alterar.

## Tarefas
- [x] 1. Banco: `supabase/migrations/*.sql`, `tests/db.sql` (isolamento entre grupos, dono, convite, código de aparelho)
- [x] 2. Funções puras: `js/util.js`, `tests/util.test.mjs`
- [x] 3. Dados: `js/store.js` (carregar, cache, tempo real, alterações)
- [x] 4. Telas: `js/app.js`, `js/places.js`, `css/app.css`
- [x] 5. PWA: `manifest.webmanifest`, `sw.js`, ícones
- [x] 6. Teste no navegador, publicação
