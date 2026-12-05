// Fator R — apuração indicativa (Simples Nacional). Visual de mesa de cálculo.
import { iniciarPagina } from './shell.js';
import * as svc from '../services/fatorr.js';
import { empresasParaSelecao } from '../services/obrigacoes.js';
import { janela, avaliar, alertas, historico } from '../utils/fatorr.js';
import { lerMoeda } from '../utils/moeda.js';
import { addMeses, tituloMes } from '../utils/datas.js';
import { hojeISO, moeda, dataBR, esc } from '../utils/formatacao.js';

const ctx = await iniciarPagina('/pages/fator-r');
if (ctx) {
  if (!document.querySelector('link[href*="fator-r.css"]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = '/css/fator-r.css';
    document.head.append(l);
  }

  const { main, ws, podeEditar, podeObrigacoes, aviso } = ctx;
  const $ = id => document.getElementById(id);
  const pct = f =>
    (f * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
  const mesAno = iso => dataBR(iso).slice(3);

  let cfg = { limite: 28, fonte: '', padrao: true };
  let linhas = [];
  let empresas = [];
  const estado = {
    competencia: hojeISO().slice(0, 7),
    visao: 'acompanhadas',
    busca: ''
  };

  try {
    [cfg, empresas] = await Promise.all([
      svc.configuracao(ws.id),
      empresasParaSelecao()
    ]);
  } catch (err) {
    console.error(err);
    aviso('Não foi possível carregar os parâmetros: ' + err.message, 'erro');
  }

  main.innerHTML = `
  <div class="fr-page">
    <div class="cabecalho">
      <div>
        <h1>Fator R</h1>
        <p class="sub">Folha dos últimos 12 meses sobre a receita bruta do mesmo período.
          Número <strong>indicativo</strong> para planejamento de anexo — não substitui a análise da atividade.</p>
      </div>
      <div class="acoes">
        <button type="button" class="btn" id="btn-cfg">Parâmetros</button>
        ${podeObrigacoes ? `
          <a class="btn" href="/pages/importar#fatorr">Importar</a>
          <button type="button" class="btn btn-primario" id="lancar">Lançar mês</button>
        ` : ''}
      </div>
    </div>

    <div class="fr-cfg" id="painel-cfg">
      <strong>Parâmetros do ambiente</strong>
      <div class="linha">
        <label>Limite (%)
          <input type="number" id="limite" min="0.01" max="100" step="0.01" style="width:6.5rem"
            ${podeEditar ? '' : 'disabled'}>
        </label>
        <label>Fonte normativa
          <input id="fonte" style="min-width:16rem" ${podeEditar ? '' : 'disabled'}
            placeholder="Ex.: LC 123/2006, art. 18 §5º-J">
        </label>
        ${podeEditar ? '<button type="button" class="btn btn-sm" id="salvar-cfg">Salvar</button>' : ''}
      </div>
      <p id="nota-cfg" style="margin:.5rem 0 0;font-size:.8rem"></p>
    </div>

    <div class="fr-strip" id="faixa">
      <div>
        <div class="lbl">Período de apuração</div>
        <div class="val" id="faixa-periodo">—</div>
      </div>
      <div>
        <div class="lbl">Janela de 12 meses</div>
        <div class="val" id="faixa-janela">—</div>
      </div>
      <div>
        <div class="lbl">Limite adotado</div>
        <div class="val limite-num" id="faixa-limite">${String(cfg.limite).replace('.', ',')}%</div>
      </div>
    </div>

    <div class="fr-toolbar">
      <label>Competência
        <input type="month" id="comp">
      </label>
      <label>Escopo
        <select id="visao">
          <option value="acompanhadas">Só acompanhadas</option>
          <option value="simples">Simples + acompanhadas</option>
        </select>
      </label>
      <label>Empresa
        <input type="search" id="busca" placeholder="Filtrar por nome…" style="min-width:12rem">
      </label>
      <span class="spacer"></span>
    </div>

    <div class="fr-resumo" id="resumo"></div>

    <div class="rolagem">
      <table class="fr-ledger">
        <thead>
          <tr>
            <th>Empresa</th>
            <th class="num">Meses</th>
            <th class="num">Folha 12m</th>
            <th class="num">Receita 12m</th>
            <th class="num">Fator R</th>
            <th>Situação</th>
            <th class="num">Δ limite</th>
            <th></th>
          </tr>
        </thead>
        <tbody id="linhas"></tbody>
      </table>
    </div>

    <p class="fr-nota">
      <strong>Leitura do número.</strong> Folha = salários e 13º, pró-labore, autônomos PF, FGTS e INSS patronal.
      Distribuição de lucros e aluguéis não entram. A classificação em Anexo III ou V depende da atividade
      e de regras de início de atividade — confira a legislação vigente
      ${cfg.fonte ? `(ref.: ${esc(cfg.fonte)})` : ''}.
    </p>
  </div>`;

  $('comp').value = estado.competencia;
  $('visao').value = estado.visao;
  $('limite').value = cfg.limite;
  $('fonte').value = cfg.fonte;

  const notaCfg = () => {
    $('nota-cfg').textContent = cfg.padrao
      ? 'Limite padrão 28% em uso. Ajuste e salve se a política do escritório for outra.'
      : 'Parâmetros gravados neste ambiente.';
  };
  notaCfg();

  function meterHtml(fator, limitePct) {
    if (fator == null) return '';
    const lim = limitePct / 100;
    const pctVal = Math.min(fator / (lim * 1.5), 1) * 100; // escala até 1.5× o limite
    const markLeft = (lim / (lim * 1.5)) * 100;
    const cls = fator >= lim ? 'acima' : 'abaixo';
    return `<div class="fr-meter ${cls}" title="Marca = limite ${limitePct}%">
      <i style="width:${pctVal.toFixed(1)}%"></i>
      <span class="mark" style="left:${markLeft.toFixed(1)}%"></span>
    </div>`;
  }

  const ROTULO = {
    acima: ['Anexo III (ind.)', 'acima'],
    abaixo: ['Anexo V (ind.)', 'abaixo'],
    sem_dados: ['Sem lançamentos', 'neutro'],
    receita_zero: ['Receita zero', 'neutro'],
    sem_receita: ['Sem receita', 'neutro']
  };

  function desenhar() {
    const comp = estado.competencia + '-01';
    const j = janela(comp);
    const termo = estado.busca.trim().toLowerCase();
    const limitePct = cfg.limite;

    $('faixa-periodo').innerHTML = `${tituloMes(comp)}<small>competência de referência</small>`;
    $('faixa-janela').innerHTML = `${mesAno(j.inicio)} → ${mesAno(j.fim)}<small>${j.regra?.descricao || '12 meses'}</small>`;
    $('faixa-limite').textContent = String(limitePct).replace('.', ',') + '%';

    const filtradas = linhas.filter(x =>
      (estado.visao === 'simples' || x.acompanhar) &&
      (!termo || x.razao_social.toLowerCase().includes(termo))
    );

    const avaliadas = filtradas.map(x => ({
      x,
      r: avaliar({ folha: x.folha, receita: x.receita, meses: x.meses }, limitePct / 100)
    }));

    let nAcima = 0, nAbaixo = 0, nSem = 0, nAlerta = 0;
    avaliadas.forEach(({ r, x }) => {
      if (r.situacao === 'acima') nAcima++;
      else if (r.situacao === 'abaixo') nAbaixo++;
      else nSem++;
      const al = alertas(x, r, limitePct / 100);
      if (al?.length) nAlerta++;
    });

    $('resumo').innerHTML = `
      <span class="fr-pill"><strong>${avaliadas.length}</strong> na lista</span>
      <span class="fr-pill acima"><strong>${nAcima}</strong> ≥ limite</span>
      <span class="fr-pill abaixo"><strong>${nAbaixo}</strong> &lt; limite</span>
      <span class="fr-pill"><strong>${nSem}</strong> sem base</span>
      ${nAlerta ? `<span class="fr-pill alerta"><strong>${nAlerta}</strong> com alerta</span>` : ''}
    `;

    if (!avaliadas.length) {
      $('linhas').innerHTML = `<tr><td colspan="8" style="padding:2rem;text-align:center;color:var(--fr-slate)">
        Nenhuma empresa neste recorte. Marque empresas para acompanhamento ou amplie o escopo.
      </td></tr>`;
      return;
    }

    // Ordena: abaixo do limite primeiro (mais atenção), depois acima, depois sem dados
    const ordem = { abaixo: 0, receita_zero: 1, sem_receita: 2, sem_dados: 3, acima: 4 };
    avaliadas.sort((a, b) => (ordem[a.r.situacao] ?? 9) - (ordem[b.r.situacao] ?? 9)
      || a.x.razao_social.localeCompare(b.x.razao_social));

    $('linhas').innerHTML = avaliadas.map(({ x, r }) => {
      const [rotulo, cls] = ROTULO[r.situacao] || ['—', 'neutro'];
      const fatorTxt = r.fator != null ? pct(r.fator) : '—';
      const delta = r.saldo != null
        ? (r.saldo >= 0 ? '+' : '') + moeda(r.saldo)
        : '—';
      const al = alertas(x, r, limitePct / 100);
      return `<tr>
        <td>
          <a class="empresa-nome" href="/pages/empresa?id=${x.company_id}">${esc(x.razao_social)}</a>
          <div class="meta">${x.acompanhar ? 'Em acompanhamento' : 'Fora da lista fixa'}${al?.length ? ' · ' + esc(al[0]) : ''}</div>
        </td>
        <td class="num">${x.meses || 0}/12</td>
        <td class="num">${moeda(x.folha)}</td>
        <td class="num">${moeda(x.receita)}</td>
        <td class="num">
          <div class="fr-fator ${cls}">${fatorTxt}</div>
          ${meterHtml(r.fator, limitePct)}
        </td>
        <td><span class="fr-sit ${cls}">${rotulo}</span></td>
        <td class="num" style="font-family:var(--fr-mono);font-size:.85rem">${delta}</td>
        <td>
          <div class="fr-actions">
            ${podeObrigacoes ? `<button type="button" data-acao="lancar" data-id="${x.company_id}">Lançar</button>` : ''}
            <button type="button" data-acao="hist" data-id="${x.company_id}">Histórico</button>
            ${podeEditar ? `<button type="button" data-acao="toggle" data-id="${x.company_id}">${x.acompanhar ? 'Remover' : 'Acompanhar'}</button>` : ''}
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  async function carregar() {
    const comp = estado.competencia + '-01';
    const j = janela(comp);
    $('linhas').innerHTML = `<tr><td colspan="8" style="padding:1.5rem;text-align:center;color:var(--fr-slate)">Calculando janela ${mesAno(j.inicio)}–${mesAno(j.fim)}…</td></tr>`;
    try {
      linhas = await svc.calcular(ws.id, j.inicio, j.fim);
      desenhar();
    } catch (err) {
      console.error(err);
      $('linhas').innerHTML = `<tr><td colspan="8" class="erro" style="padding:1.25rem">
        Não foi possível carregar: ${esc(err.message)}. Verifique se as migrations de Fator R foram aplicadas.
      </td></tr>`;
    }
  }

  // ---- Lançamento mensal ----
  function abrirLancamento({ companyId = '', competencia = '' } = {}) {
    const dlg = document.createElement('dialog');
    dlg.className = 'fr-modal';
    const opts = empresas.map(e =>
      `<option value="${e.id}" ${e.id === companyId ? 'selected' : ''}>${esc(e.razao_social)}</option>`
    ).join('');
    dlg.innerHTML = `
      <div class="fr-modal-h">Lançamento mensal</div>
      <form class="fr-modal-b" id="form-lanc" novalidate>
        <div class="campo">
          <label>Empresa</label>
          <select name="company_id" required>${opts}</select>
        </div>
        <div class="campo">
          <label>Competência</label>
          <input type="month" name="competencia" value="${esc(competencia)}" required>
        </div>
        <div class="fr-grid-2">
          <div class="campo"><label>Receita bruta</label><input name="receita_bruta" placeholder="0,00" inputmode="decimal"></div>
          <div class="campo"><label>Salários + 13º</label><input name="salarios" placeholder="0,00" inputmode="decimal"></div>
          <div class="campo"><label>Pró-labore</label><input name="pro_labore" placeholder="0,00" inputmode="decimal"></div>
          <div class="campo"><label>Autônomos PF</label><input name="autonomos" placeholder="0,00" inputmode="decimal"></div>
          <div class="campo"><label>Encargos (FGTS/INSS)</label><input name="encargos" placeholder="0,00" inputmode="decimal"></div>
        </div>
        <p class="erro" id="lanc-erro" role="alert"></p>
      </form>
      <div class="fr-modal-f">
        <button type="button" class="btn" id="lanc-cancel">Cancelar</button>
        <button type="button" class="btn btn-primario" id="lanc-ok">Gravar</button>
      </div>`;
    document.body.append(dlg);
    dlg.showModal();

    const fechar = () => { dlg.close(); dlg.remove(); };
    dlg.querySelector('#lanc-cancel').onclick = fechar;

    // Se já existe movimento, pré-preenche
    (async () => {
      if (!companyId || !competencia) return;
      try {
        const movs = await svc.movimentos(companyId);
        const m = movs.find(x => x.competencia?.startsWith(competencia));
        if (!m) return;
        const f = dlg.querySelector('#form-lanc');
        ['receita_bruta', 'salarios', 'pro_labore', 'autonomos', 'encargos'].forEach(k => {
          if (m[k] != null) f[k].value = Number(m[k]).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        });
      } catch (_) { /* ok */ }
    })();

    dlg.querySelector('#lanc-ok').onclick = async () => {
      const f = dlg.querySelector('#form-lanc');
      const err = dlg.querySelector('#lanc-erro');
      err.textContent = '';
      try {
        const dados = {
          company_id: f.company_id.value,
          competencia: f.competencia.value + '-01',
          receita_bruta: lerMoeda(f.receita_bruta.value) ?? 0,
          salarios: lerMoeda(f.salarios.value) ?? 0,
          pro_labore: lerMoeda(f.pro_labore.value) ?? 0,
          autonomos: lerMoeda(f.autonomos.value) ?? 0,
          encargos: lerMoeda(f.encargos.value) ?? 0
        };
        if (!dados.company_id || !f.competencia.value) throw new Error('Informe empresa e competência.');
        await svc.salvarMovimento(ws.id, dados);
        aviso('Lançamento gravado.');
        fechar();
        carregar();
      } catch (e) {
        err.textContent = e.message;
      }
    };
  }

  // ---- Histórico ----
  async function abrirHistorico(companyId) {
    const emp = linhas.find(l => l.company_id === companyId);
    const dlg = document.createElement('dialog');
    dlg.className = 'fr-modal';
    dlg.innerHTML = `<div class="fr-modal-h">Histórico — ${esc(emp?.razao_social || 'Empresa')}</div>
      <div class="fr-modal-b"><p style="color:var(--fr-slate)">Carregando…</p></div>
      <div class="fr-modal-f"><button type="button" class="btn" id="fechar">Fechar</button></div>`;
    document.body.append(dlg);
    dlg.showModal();
    const fechar = () => { dlg.close(); dlg.remove(); };
    dlg.querySelector('#fechar').onclick = fechar;

    try {
      const movs = await svc.movimentos(companyId);
      const lim = cfg.limite / 100;
      const hist = historico(movs, movs.map(m => m.competencia).sort(), lim);
      const body = dlg.querySelector('.fr-modal-b');
      if (!movs.length) {
        body.innerHTML = '<p style="color:var(--fr-slate)">Nenhum lançamento registrado.</p>';
        return;
      }
      body.innerHTML = `
        <ul class="fr-hist-list">
          ${movs.sort((a, b) => b.competencia.localeCompare(a.competencia)).map(m => {
            const h = hist.find(x => x.competencia === m.competencia);
            const fat = h?.fator != null ? pct(h.fator) : '—';
            return `<li>
              <span class="mes">${mesAno(m.competencia)}</span>
              <span>R ${moeda(m.receita_bruta)} · F ${moeda((m.salarios || 0) + (m.pro_labore || 0) + (m.autonomos || 0) + (m.encargos || 0))}</span>
              <span style="font-family:var(--fr-mono);font-weight:600">${fat}
                ${podeObrigacoes ? `
                  <button type="button" class="btn-fr" data-edit="${m.competencia}" style="margin-left:.35rem">Editar</button>
                  <button type="button" class="btn-fr" data-del="${m.id}">Excluir</button>
                ` : ''}
              </span>
            </li>`;
          }).join('')}
        </ul>`;
      body.onclick = async ev => {
        const e = ev.target.closest('[data-edit]');
        const d = ev.target.closest('[data-del]');
        if (e) {
          fechar();
          abrirLancamento({ companyId, competencia: e.dataset.edit.slice(0, 7) });
        } else if (d && confirm('Excluir este lançamento?')) {
          try {
            await svc.excluirMovimento(d.dataset.del);
            aviso('Lançamento excluído.');
            fechar();
            carregar();
          } catch (err) { aviso(err.message, 'erro'); }
        }
      };
    } catch (err) {
      dlg.querySelector('.fr-modal-b').innerHTML =
        `<p class="erro">${esc(err.message)}</p>`;
    }
  }

  // ---- Eventos ----
  $('btn-cfg').onclick = () => $('painel-cfg').classList.toggle('aberto');

  $('comp').onchange = e => {
    if (e.target.value) {
      estado.competencia = e.target.value;
      carregar();
    }
  };
  $('visao').onchange = e => { estado.visao = e.target.value; desenhar(); };
  $('busca').oninput = e => { estado.busca = e.target.value; desenhar(); };

  if (podeObrigacoes) {
    $('lancar').onclick = () =>
      abrirLancamento({ competencia: addMeses(estado.competencia + '-01', -1).slice(0, 7) });
  }

  if (podeEditar) {
    $('salvar-cfg').onclick = async () => {
      const lim = Number($('limite').value);
      if (!(lim > 0 && lim <= 100)) return aviso('Informe um limite entre 0,01 e 100.', 'erro');
      try {
        await svc.salvarConfiguracao(ws.id, lim, $('fonte').value.trim());
        cfg = { limite: lim, fonte: $('fonte').value.trim(), padrao: false };
        notaCfg();
        aviso('Parâmetros salvos.');
        desenhar();
      } catch (err) { aviso(err.message, 'erro'); }
    };
  }

  $('linhas').onclick = async ev => {
    const b = ev.target.closest('[data-acao]');
    if (!b) return;
    const id = b.dataset.id;
    if (b.dataset.acao === 'lancar') {
      return abrirLancamento({
        companyId: id,
        competencia: addMeses(estado.competencia + '-01', -1).slice(0, 7)
      });
    }
    if (b.dataset.acao === 'hist') return abrirHistorico(id);
    if (b.dataset.acao === 'toggle') {
      const x = linhas.find(l => l.company_id === id);
      b.disabled = true;
      try {
        await svc.definirAcompanhar(id, !x.acompanhar);
        aviso(x.acompanhar ? 'Removida do acompanhamento.' : 'Incluída no acompanhamento.');
        carregar();
      } catch (err) {
        aviso(err.message, 'erro');
        b.disabled = false;
      }
    }
  };

  carregar();
}
