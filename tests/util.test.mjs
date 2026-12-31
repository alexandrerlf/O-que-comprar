import test from 'node:test';
import assert from 'node:assert/strict';
import * as u from '../js/util.js';

test('html escapa texto do usuário e mantém html aninhado', () => {
  assert.equal(String(u.html`<b>${'<img onerror="x">'}</b>${[u.html`<i></i>`, null, 0]}`),
    '<b>&lt;img onerror=&quot;x&quot;&gt;</b><i></i>0');
});
test('datas', () => {
  assert.deepEqual(u.dateParts('2026-12-24', '2026-12-23'), { day: 24, month: 'dez', week: 'quinta', when: 'amanhã', late: false });
  assert.equal(u.dateParts('2027-01-02', '2026-12-23').when, 'em 10 dias');
  assert.equal(u.dateParts('2026-12-20', '2026-12-23').late, true);
});
test('quantidade do item', () => {
  assert.deepEqual(u.parseItem(' 2 kg de arroz '), { qty: '2 kg', name: 'arroz' });
  assert.deepEqual(u.parseItem('12 ovos'), { qty: '12', name: 'ovos' });
  assert.deepEqual(u.parseItem('2 limões'), { qty: '2', name: 'limões' });
  assert.deepEqual(u.parseItem('1,5 L leite'), { qty: '1,5 L', name: 'leite' });
  assert.deepEqual(u.parseItem('500g café'), { qty: '500 g', name: 'café' });
  assert.deepEqual(u.parseItem('Arroz'), { qty: null, name: 'Arroz' });
  assert.deepEqual(u.parseItem('51'), { qty: null, name: '51' });
});
test('códigos', () => {
  assert.deepEqual(u.parseCode('https://x.io/a/#convite=abcdefghjk23'), { type: 'invite', code: 'ABCDEFGHJK23' });
  assert.deepEqual(u.parseCode('abcd-efgh'), { type: 'device', code: 'ABCDEFGH' });
  assert.equal(u.parseCode('oi'), null);
});
test('ordem e iniciais', () => {
  const l = [{ id: 1, date: '2027-01-01', created_at: 'a' }, { id: 2, date: '2026-12-24', created_at: 'b' }, { id: 3, date: '2026-01-01', created_at: 'c', done_at: 'z' }];
  assert.deepEqual(u.upcoming(l).map((p) => p.id), [2, 1]);
  assert.equal(u.initials('ana maria souza'), 'AS');
});
test('locais', () => {
  const [p] = u.toPlaces({ features: [{ properties: { name: 'Feira', street: 'Rua A', housenumber: '10', city: 'Recife', state: 'Pernambuco' }, geometry: { coordinates: [-34.9, -8.05] } }] });
  assert.deepEqual(p, { name: 'Feira', address: 'Rua A, 10, Recife, Pernambuco', lat: -8.05, lng: -34.9 });
  assert.equal(u.directionsUrl({ place_name: 'Feira & cia' }), 'https://www.google.com/maps/dir/?api=1&destination=Feira%20%26%20cia');
});
test('locais do Nominatim', () => {
  const [p, q] = u.fromNominatim({ features: [
    { properties: { name: 'Manauara Shopping', address: { road: 'Avenida Mário Ypiranga', house_number: '1300', suburb: 'Adrianópolis', city: 'Manaus', state: 'Amazonas' } }, geometry: { coordinates: [-60.0115, -3.1047] } },
    { properties: { name: '', address: { road: 'Rua B', town: 'Iranduba', state: 'Amazonas' } }, geometry: { coordinates: [-60.18, -3.28] } },
  ] });
  assert.deepEqual(p, { name: 'Manauara Shopping', address: 'Avenida Mário Ypiranga, 1300, Adrianópolis, Manaus, Amazonas', lat: -3.1047, lng: -60.0115 });
  assert.deepEqual(q, { name: 'Rua B', address: 'Iranduba, Amazonas', lat: -3.28, lng: -60.18 });
  assert.deepEqual(u.fromNominatim({}), []);
});
test('locais do Geoapify', () => {
  const geo = { features: [{ properties: { name: 'Manauara Shopping', street: 'Avenida Mário Ypiranga', housenumber: '1300', suburb: 'Adrianópolis', city: 'Manaus', state: 'Amazonas' }, geometry: { coordinates: [-60.0115, -3.1047] } },
    { properties: { street: 'Rua Ramos Ferreira', city: 'Manaus', state: 'Amazonas' }, geometry: { coordinates: [-60.02, -3.13] } }] };
  assert.deepEqual(u.fromGeoapify(geo), [
    { name: 'Manauara Shopping', address: 'Avenida Mário Ypiranga, 1300, Adrianópolis, Manaus, Amazonas', lng: -60.0115, lat: -3.1047 },
    { name: 'Rua Ramos Ferreira', address: 'Manaus, Amazonas', lng: -60.02, lat: -3.13 }]);
  assert.deepEqual(u.fromGeoapify({}), []);
});
