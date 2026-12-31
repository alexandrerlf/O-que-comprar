// Busca de lugares feita pelo servidor do app, para o celular não depender de
// alcançar os serviços de mapa pela própria rede. Usa o Geoapify, com a chave
// guardada nos segredos do Supabase (GEOAPIFY_KEY); devolve o GeoJSON dele.
// O Photon e o Nominatim recusam buscas vindas de servidores na nuvem.
const APP = 'https://alexandrerlf.github.io';
const CORS = { 'Access-Control-Allow-Origin': APP, 'Vary': 'Origin' };

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', ...extra } });
const num = (v: string | null, lim: number) => {
  const n = Number(v);
  return v !== null && v !== '' && Number.isFinite(n) && Math.abs(n) <= lim ? n : null;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET' } });
  const origin = req.headers.get('origin');
  if (req.method !== 'GET' || (origin && origin !== APP)) return json({ error: 'nao_permitido' }, 403);

  const u = new URL(req.url);
  const q = (u.searchParams.get('q') || '').trim().slice(0, 120);
  const lat = num(u.searchParams.get('lat'), 90);
  const lon = num(u.searchParams.get('lon'), 180);
  if (q.length < 3 || lat === null || lon === null) return json({ error: 'parametros' }, 400);

  const key = Deno.env.get('GEOAPIFY_KEY');
  if (!key) return json({ error: 'sem_chave' }, 503);
  const params = new URLSearchParams({ text: q, limit: '5', lang: 'pt', format: 'geojson',
    filter: 'countrycode:br', bias: `proximity:${lon},${lat}`, apiKey: key });
  try {
    const res = await fetch(`https://api.geoapify.com/v1/geocode/autocomplete?${params}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return json({ error: `geoapify_${res.status}` }, 502);
    return json(await res.json(), 200, { 'Cache-Control': 'public, max-age=3600' });
  } catch {
    return json({ error: 'geoapify_falhou' }, 502);
  }
});
