// Página individual da empresa: dados, obrigações vinculadas e histórico.
import { iniciarPagina } from './shell.js';
import { obter, definirAtiva, obrigacoesDaEmpresa, historicoDaEmpresa } from '../services/empresas.js';
import { abrirFormulario } from './empresa-form.js';
import { cnpj, cep, dataBR, esc } from '../utils/formatacao.js';
import { REGIMES, STATUS_OBRIGACAO, sim } from '../utils/rotulos.js';

const ctx = await iniciarPagina('/pages/empresas');
if (ctx) {
  const { main, ws, podeEditar, aviso } = ctx;
  const id = new URLSearchParams(location.search).get('id');
  const dado = (rotulo, valor) => `<div><dt>${rotulo}</dt><dd>${valor ? esc(valor) : '—'}</dd></div>`;

  async function render() {
    main.innerHTML = '<p>Carregando…</p>';
    try {
      const e = id ? await obter(id) : null;
      if (!e) { main.innerHTML = '<p>Empresa não encontrada. <a href="/pages/empresas">Voltar para a lista</a></p>'; return; }
      const end = e.endereco || {};
      const enderecoTxt = [end.logradouro, end.numero, end.complemento, end.bairro].filter(Boolean).join(', ');
      const obrigacoes = await obrigacoesDaEmpresa(id);
      const hist = await historicoDaEmpresa(obrigacoes.map(o => o.id));
      main.innerHTML = `
        <p><a href="/pages/empresas">← Empresas</a></p>
        <div class="cabecalho"><div><h1>${esc(e.razao_social)}</h1>
          <p class="sub">${cnpj(e.cnpj)} · <span class="badge ${e.ativa ? 'ok' : 'neutro'}">${e.ativa ? 'Ativa' : 'Inativa'}</span></p></div>
          ${podeEditar ? `<div class="acoes"><button class="btn" id="editar">Editar</button>
            <button class="btn" id="alternar">${e.ativa ? 'Inativar' : 'Reativar'}</button></div>` : ''}</div>
        <section class="cartao"><h2>Dados cadastrais</h2><dl class="dados">
          ${dado('Nome fantasia', e.nome_fantasia)}${dado('Inscrição estadual', e.inscricao_estadual)}${dado('Inscrição municipal', e.inscricao_municipal)}
          ${dado('Endereço', enderecoTxt)}${dado('Município/UF', [e.municipio, e.estado].filter(Boolean).join('/'))}${dado('CEP', cep(e.cep))}
          ${dado('Telefone', e.telefone)}${dado('E-mail', e.email)}</dl></section>
        <section class="cartao"><h2>Dados tributários</h2><dl class="dados">
          ${dado('Regime tributário', REGIMES[e.regime_tributario])}${dado('CNAE principal', e.cnae_principal)}
          ${dado('CNAEs secundários', (e.cnaes_secundarios || []).join(', '))}${dado('Atividade econômica', e.atividade_economica)}
          ${dado('Início das atividades', e.data_inicio_atividades ? dataBR(e.data_inicio_atividades) : '')}${dado('Situação cadastral', e.situacao_cadastral)}
          ${dado('Particularidades', e.particularidades_tributarias)}</dl></section>
        <section class="cartao"><h2>Informações operacionais</h2><dl class="dados">
          ${dado('Possui funcionários', sim(e.possui_funcionarios))}${dado('Possui inscrição estadual', sim(e.possui_inscricao_estadual))}
          ${dado('Contribuinte do ICMS', sim(e.contribuinte_icms))}${dado('Operações interestaduais', sim(e.operacoes_interestaduais))}
          ${dado('Retenções tributárias', sim(e.possui_retencoes))}${dado('Acompanhar Fator R', sim(e.fator_r))}${dado('Observações internas', e.observacoes)}</dl></section>
        <section class="cartao"><h2>Obrigações vinculadas</h2>
          ${obrigacoes.length ? `<div class="rolagem"><table class="tabela"><thead><tr><th>Obrigação</th><th>Competência</th><th>Vencimento</th><th>Situação</th></tr></thead><tbody>
            ${obrigacoes.map(o => `<tr><td>${esc(o.obligation_types?.nome || o.titulo || 'Sem tipo')}</td>
              <td>${o.competencia ? dataBR(o.competencia).slice(3) : '—'}</td><td>${dataBR(o.data_vencimento)}</td>
              <td><span class="badge ${o.status_efetivo === 'atrasada' ? 'critico' : ['concluida', 'transmitida'].includes(o.status_efetivo) ? 'ok' : 'neutro'}">${STATUS_OBRIGACAO[o.status_efetivo] || o.status_efetivo}</span></td></tr>`).join('')}
            </tbody></table></div>` : '<p class="vazio">Nenhuma obrigação vinculada ainda. O cadastro de obrigações chega na Etapa 3.</p>'}</section>
        <section class="cartao"><h2>Histórico</h2>
          ${hist.length ? `<ul class="historico">${hist.map(h => `<li>${new Date(h.created_at).toLocaleString('pt-BR')} — obrigação ${h.operacao === 'INSERT' ? 'criada' : 'alterada'} (${STATUS_OBRIGACAO[h.dados_novos?.status] || '—'})</li>`).join('')}</ul>`
            : '<p class="vazio">Sem movimentações registradas.</p>'}</section>`;
      if (podeEditar) {
        document.getElementById('editar').onclick = () => abrirFormulario({ workspaceId: ws.id, empresa: e, aoSalvar: msg => { aviso(msg); render(); } });
        document.getElementById('alternar').onclick = async () => {
          if (!confirm(e.ativa ? 'Inativar esta empresa? Os dados e o histórico são mantidos.' : 'Reativar esta empresa?')) return;
          try { await definirAtiva(id, !e.ativa); aviso(e.ativa ? 'Empresa inativada.' : 'Empresa reativada.'); render(); }
          catch (err) { aviso(err.message, 'erro'); }
        };
      }
    } catch (err) { console.error(err); main.innerHTML = `<p class="erro">Não foi possível carregar a empresa: ${esc(err.message)}</p>`; }
  }
  render();
}
