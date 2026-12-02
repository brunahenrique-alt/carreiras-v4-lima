
/* ------------------------------------------------------------------
   Reavaliação da janela salarial.
   Roda sozinha quando alguém muda Vaga, Pretensão mínima ou Pretensão
   máxima na aba Vagas (e quando uma vaga é salva pelo formulário).
   Só mexe em quem está "Em análise" ou "Desclassificado: pretensão fora
   da faixa". Decisões manuais (outros motivos) nunca são alteradas.
   ------------------------------------------------------------------ */
function reavaliarPretensoes() {
  const ss = SpreadsheetApp.getActive();
  const abaV = ss.getSheetByName(ABA_VAGAS), abaI = ss.getSheetByName(ABA_INSCRICOES);
  if (!abaV || !abaI || abaI.getLastRow() < 2) return 0;
  const [cabV, ...linV] = abaV.getDataRange().getDisplayValues();
  const jV = cabV.indexOf('Vaga'), jMin = cabV.indexOf('Pretensão mínima'), jMax = cabV.indexOf('Pretensão máxima');
  const faixas = {};
  linV.forEach(l => {
    const nome = String(l[jV] || '').trim().toLowerCase();
    if (!nome) return;
    const min = jMin >= 0 ? valorReais(l[jMin]) : NaN, max = jMax >= 0 ? valorReais(l[jMax]) : NaN;
    if (isNaN(min) && isNaN(max)) return;
    faixas[nome] = { min, max, texto: !isNaN(min) && !isNaN(max) ? reais(min) + ' a ' + reais(max)
      : !isNaN(min) ? reais(min) + ' ou mais' : 'até ' + reais(max) };
  });
  const cab = abaI.getRange(1, 1, 1, abaI.getLastColumn()).getDisplayValues()[0];
  const iP = cab.indexOf('Pretensão salarial'), iS = cab.indexOf('Situação'), iV = cab.indexOf('Vagas'), iF = cab.indexOf('Faixa da vaga');
  if (iP < 0 || iS < 0 || iV < 0) return 0;
  const n = abaI.getLastRow() - 1;
  const linhas = abaI.getRange(2, 1, n, cab.length).getDisplayValues();
  const FORA = 'Desclassificado: pretensão fora da faixa';
  let mudou = 0;
  const sit = linhas.map(l => {
    const atual = String(l[iS] || '').trim();
    if (atual !== '' && atual !== 'Em análise' && atual !== FORA) return [l[iS]];
    const f = faixas[String(l[iV] || '').trim().toLowerCase()];
    const p = valorReais(l[iP]);
    let nova = 'Em análise';
    if (f && !isNaN(p) && ((!isNaN(f.min) && p < f.min) || (!isNaN(f.max) && p > f.max))) nova = FORA;
    if (nova !== atual) mudou++;
    return [nova];
  });
  abaI.getRange(2, iS + 1, n, 1).setValues(sit);
  if (iF >= 0) {
    const fx = linhas.map(l => { const f = faixas[String(l[iV] || '').trim().toLowerCase()]; return [f ? f.texto : l[iF]]; });
    abaI.getRange(2, iF + 1, n, 1).setValues(fx);
  }
  return mudou;
}

function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const aba = e.range.getSheet();
    if (aba.getName() !== ABA_VAGAS) return;
    const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];
    const cols = ['Vaga', 'Pretensão mínima', 'Pretensão máxima'].map(h => cab.indexOf(h) + 1).filter(c => c > 0);
    const c1 = e.range.getColumn(), c2 = c1 + e.range.getNumColumns() - 1;
    if (cols.some(c => c >= c1 && c <= c2)) reavaliarPretensoes();
  } catch (err) {}
}
