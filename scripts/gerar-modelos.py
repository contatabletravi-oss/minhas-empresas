# Gera as planilhas-modelo de importação (assets/modelos/*.xlsx).
# Uso: python3 scripts/gerar-modelos.py   (requer openpyxl)
import json, os
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter

SAIDA = os.path.join(os.path.dirname(__file__), '..', 'assets', 'modelos')
os.makedirs(SAIDA, exist_ok=True)
F = 'Arial'
UFS = 'AC,AL,AP,AM,BA,CE,DF,ES,GO,MA,MT,MS,MG,PA,PB,PR,PE,PI,RJ,RN,RS,RO,RR,SC,SP,SE,TO'
SN = 'Sim,Não'
REGIMES = 'Simples Nacional,Lucro Presumido,Lucro Real,MEI'
STATUS_OB = 'Pendente,Em andamento,Aguardando documentação,Aguardando cliente,Transmitida,Concluída,Dispensada'
DEPS = 'Fiscal,Contábil,Pessoal,Societário,Financeiro'
PRIO = 'Baixa,Média,Alta,Urgente'
STATUS_TF = 'Pendente,Em andamento,Concluída,Cancelada'

# (rótulo, obrigatória, formato/valores aceitos, exemplo, tipo da coluna, validação)
# tipo: t = texto, d = data, n = número (R$), c = competência (texto MM/AAAA)
MODELOS = {
 'empresas': {
  'arquivo': 'modelo-empresas.xlsx', 'aba': 'Empresas', 'titulo': 'Importação de empresas',
  'resumo': 'Cada linha cadastra uma empresa. CNPJ já cadastrado é ignorado (nada é sobrescrito).',
  'colunas': [
   ('Razão social *', True, 'Texto', 'EXEMPLO – Comércio Silva Ltda', 't', None),
   ('Nome fantasia', False, 'Texto', 'Silva Modas', 't', None),
   ('CNPJ *', True, '14 dígitos, com ou sem pontuação (CNPJ válido)', '11.222.333/0001-81', 't', None),
   ('Inscrição estadual', False, 'Texto', '123456789', 't', None),
   ('Inscrição municipal', False, 'Texto', '98765', 't', None),
   ('Logradouro', False, 'Texto', 'Rua das Flores', 't', None),
   ('Número', False, 'Texto', '120', 't', None),
   ('Complemento', False, 'Texto', 'Sala 2', 't', None),
   ('Bairro', False, 'Texto', 'Centro', 't', None),
   ('Município', False, 'Texto', 'Londrina', 't', None),
   ('UF', False, 'Sigla do estado', 'PR', 't', UFS),
   ('CEP', False, '8 dígitos, com ou sem hífen', '86010-000', 't', None),
   ('Telefone', False, 'Texto', '(43) 3333-0000', 't', None),
   ('E-mail', False, 'E-mail válido', 'contato@silva.com.br', 't', None),
   ('Regime tributário', False, REGIMES.replace(',', ' / '), 'Simples Nacional', 't', REGIMES),
   ('CNAE principal', False, 'Código CNAE', '4781-4/00', 't', None),
   ('CNAEs secundários', False, 'Separe por vírgula', '4782-2/01, 4789-0/99', 't', None),
   ('Atividade econômica', False, 'Texto', 'Comércio varejista de roupas', 't', None),
   ('Início das atividades', False, 'Data DD/MM/AAAA', '15/03/2018', 'd', None),
   ('Situação cadastral', False, 'Texto', 'Ativa', 't', None),
   ('Particularidades tributárias', False, 'Texto', '', 't', None),
   ('Possui funcionários', False, 'Sim ou Não', 'Sim', 't', SN),
   ('Possui inscrição estadual', False, 'Sim ou Não', 'Sim', 't', SN),
   ('Contribuinte do ICMS', False, 'Sim ou Não', 'Sim', 't', SN),
   ('Operações interestaduais', False, 'Sim ou Não', 'Não', 't', SN),
   ('Retenções tributárias', False, 'Sim ou Não', 'Não', 't', SN),
   ('Acompanhar Fator R', False, 'Sim ou Não (Não = em branco)', 'Não', 't', SN),
   ('Observações', False, 'Texto', '', 't', None),
  ]},
 'obrigacoes': {
  'arquivo': 'modelo-obrigacoes.xlsx', 'aba': 'Obrigações', 'titulo': 'Importação de obrigações',
  'resumo': 'Cada linha cadastra uma obrigação. A empresa é identificada pelo CNPJ e o tipo pelo nome exato do catálogo. Obrigação repetida (empresa + tipo + competência) é ignorada.',
  'colunas': [
   ('CNPJ da empresa *', True, 'CNPJ de uma empresa já cadastrada e ativa', '11.222.333/0001-81', 't', None),
   ('Tipo de obrigação', False, 'Nome exato do tipo no Catálogo (obrigatório se não houver título)', 'DAS', 't', None),
   ('Título (se não houver tipo)', False, 'Texto livre', '', 't', None),
   ('Competência (MM/AAAA)', False, 'Mês/ano. Digite como texto, ex.: 11/2026', '11/2026', 'c', None),
   ('Vencimento *', True, 'Data DD/MM/AAAA', '20/12/2026', 'd', None),
   ('Situação', False, STATUS_OB.replace(',', ' / ') + ' (vazio = Pendente)', 'Pendente', 't', STATUS_OB),
   ('E-mail do responsável', False, 'E-mail de um membro da equipe (vazio = sem responsável)', 'fiscal@escritorio.com.br', 't', None),
   ('Departamento', False, DEPS.replace(',', ' / ') + ' (vazio = Fiscal)', 'Fiscal', 't', DEPS),
   ('Data de transmissão', False, 'Data DD/MM/AAAA', '', 'd', None),
   ('Número do recibo', False, 'Texto', '', 't', None),
   ('Data de conclusão', False, 'Data DD/MM/AAAA', '', 'd', None),
   ('Observações', False, 'Texto', 'EXEMPLO – apague esta linha', 't', None),
  ]},
 'tarefas': {
  'arquivo': 'modelo-tarefas.xlsx', 'aba': 'Tarefas', 'titulo': 'Importação de tarefas',
  'resumo': 'Cada linha cadastra uma tarefa. Empresa, responsável e obrigação vinculada são opcionais.',
  'colunas': [
   ('Título *', True, 'Texto', 'EXEMPLO – Cobrar folha de pagamento do cliente', 't', None),
   ('Descrição', False, 'Texto', 'Pedir a folha de novembro até o dia 5', 't', None),
   ('CNPJ da empresa', False, 'CNPJ de uma empresa já cadastrada', '11.222.333/0001-81', 't', None),
   ('E-mail do responsável', False, 'E-mail de um membro da equipe', 'auxiliar@escritorio.com.br', 't', None),
   ('Prioridade', False, PRIO.replace(',', ' / ') + ' (vazio = Média)', 'Alta', 't', PRIO),
   ('Prazo', False, 'Data DD/MM/AAAA', '05/12/2026', 'd', None),
   ('Situação', False, STATUS_TF.replace(',', ' / ') + ' (vazio = Pendente)', 'Pendente', 't', STATUS_TF),
   ('Obrigação vinculada (tipo)', False, 'Nome do tipo; exige CNPJ e competência da obrigação', '', 't', None),
   ('Competência da obrigação (MM/AAAA)', False, 'Mês/ano. Digite como texto', '', 'c', None),
  ]},
 'fatorr': {
  'arquivo': 'modelo-fator-r.xlsx', 'aba': 'Fator R', 'titulo': 'Importação de movimentos do Fator R',
  'resumo': 'Cada linha informa a receita e a folha de UM mês de UMA empresa. Se o mês já existir, os valores são atualizados.',
  'colunas': [
   ('CNPJ da empresa *', True, 'CNPJ de uma empresa já cadastrada', '11.222.333/0001-81', 't', None),
   ('Competência (MM/AAAA) *', True, 'Mês/ano do movimento. Digite como texto, ex.: 10/2026', '10/2026', 'c', None),
   ('Receita bruta do mês *', True, 'Valor em reais (pode usar vírgula). Zero é permitido', 18500.00, 'n', None),
   ('Salários e 13º', False, 'Valor em reais (vazio = 0)', 3200.00, 'n', None),
   ('Pró-labore', False, 'Valor em reais (vazio = 0)', 1518.00, 'n', None),
   ('Autônomos (pessoa física)', False, 'Valor em reais (vazio = 0)', 0, 'n', None),
   ('Encargos (FGTS e INSS patronal)', False, 'FGTS e contribuição patronal efetivamente recolhidos (vazio = 0)', 780.00, 'n', None),
   ('Observações', False, 'Texto', 'EXEMPLO – apague esta linha', 't', None),
  ]},
}

fino = Side(style='thin', color='BFBFBF')
borda = Border(left=fino, right=fino, top=fino, bottom=fino)
cab_fill = PatternFill('solid', start_color='0F6B5C')
obr_fill = PatternFill('solid', start_color='084A40')
exe_fill = PatternFill('solid', start_color='EDEDED')
LINHA_CAB, LINHA_EXE, LINHA_INI, LINHA_FIM = 3, 4, 5, 1004
cabecalhos = {}

for chave, m in MODELOS.items():
    wb = Workbook(); ws = wb.active; ws.title = m['aba']; n = len(m['colunas'])
    ws['A1'] = m['titulo'] + ' — Central Contábil'; ws['A1'].font = Font(name=F, size=13, bold=True)
    ws['A2'] = (f"Preencha a partir da linha {LINHA_INI}. Colunas com * são obrigatórias. A linha {LINHA_EXE} (cinza) é só um exemplo e é ignorada na importação. "
                + m['resumo'])
    ws['A2'].font = Font(name=F, size=9, italic=True, color='555555')
    ws.merge_cells(start_row=2, end_row=2, start_column=1, end_column=min(n, 6))
    ws['A2'].alignment = Alignment(wrap_text=True, vertical='top'); ws.row_dimensions[2].height = 52
    for i, (rot, obrig, fmt, ex, tipo, val) in enumerate(m['colunas'], start=1):
        L = get_column_letter(i)
        c = ws.cell(LINHA_CAB, i, rot); c.font = Font(name=F, bold=True, color='FFFFFF', size=10)
        c.fill = obr_fill if obrig else cab_fill; c.alignment = Alignment(wrap_text=True, vertical='center'); c.border = borda
        e = ws.cell(LINHA_EXE, i, ex if ex != '' else None); e.font = Font(name=F, italic=True, color='7F7F7F', size=10); e.fill = exe_fill; e.border = borda
        if tipo == 'd' and ex: pass
        ws.column_dimensions[L].width = max(14, min(34, len(rot) + 4))
        # formato das células de dados
        fmt_num = {'t': '@', 'c': '@', 'd': 'dd/mm/yyyy', 'n': '#,##0.00'}[tipo]
        for r in range(LINHA_EXE, LINHA_FIM + 1):
            ws.cell(r, i).number_format = fmt_num
            if r >= LINHA_INI: ws.cell(r, i).font = Font(name=F, size=10)
        if val:
            dv = DataValidation(type='list', formula1=f'"{val}"', allow_blank=True, showErrorMessage=True,
                                errorTitle='Valor inválido', error='Escolha um valor da lista.')
            ws.add_data_validation(dv); dv.add(f'{L}{LINHA_INI}:{L}{LINHA_FIM}')
    # data exemplo: escreve como data real para exibir o formato
    from datetime import date
    for i, (rot, obrig, fmt, ex, tipo, val) in enumerate(m['colunas'], start=1):
        if tipo == 'd' and ex:
            d, mth, y = [int(x) for x in ex.split('/')]
            ws.cell(LINHA_EXE, i).value = date(y, mth, d)
    ws.row_dimensions[LINHA_CAB].height = 32
    ws.freeze_panes = f'A{LINHA_EXE}'
    ws.sheet_view.zoomScale = 100

    # ---- Instruções ----
    wi = wb.create_sheet('Instruções')
    wi['A1'] = 'Como preencher'; wi['A1'].font = Font(name=F, size=13, bold=True)
    regras = [
        f"1. Preencha a aba “{m['aba']}” a partir da linha {LINHA_INI}. Não altere os títulos das colunas (linha {LINHA_CAB}).",
        f"2. A linha {LINHA_EXE} (cinza) é um exemplo. Pode apagá-la; se ficar, ela é ignorada.",
        '3. Colunas com * são obrigatórias. As demais podem ficar em branco.',
        '4. Datas: DD/MM/AAAA. Competências: MM/AAAA digitadas como texto (a coluna já está formatada assim).',
        '5. Salve como .xlsx (ou CSV) e envie em Importar planilhas. O sistema mostra uma prévia e só importa as linhas válidas.',
        '6. Limite: 2.000 linhas por arquivo.',
    ]
    for k, t in enumerate(regras, start=3):
        wi.cell(k, 1, t).font = Font(name=F, size=10)
    base = 3 + len(regras) + 1
    for j, t in enumerate(['Coluna', 'Obrigatória?', 'Formato / valores aceitos', 'Exemplo']):
        c = wi.cell(base, 1 + j, t); c.font = Font(name=F, bold=True, color='FFFFFF'); c.fill = cab_fill; c.border = borda
    for k, (rot, obrig, fmt, ex, tipo, val) in enumerate(m['colunas'], start=base + 1):
        vals = [rot.replace(' *', ''), 'Sim' if obrig else 'Não', fmt, '' if ex is None else (ex.strftime('%d/%m/%Y') if hasattr(ex, 'strftime') else str(ex))]
        for j, v in enumerate(vals):
            c = wi.cell(k, 1 + j, v); c.font = Font(name=F, size=10); c.border = borda; c.alignment = Alignment(wrap_text=True, vertical='top')
    for L, w in zip('ABCD', (34, 14, 70, 34)): wi.column_dimensions[L].width = w
    wb.save(os.path.join(SAIDA, m['arquivo']))
    cabecalhos[chave] = [c[0] for c in m['colunas']]
    print('gerado', m['arquivo'], len(m['colunas']), 'colunas')

json.dump(cabecalhos, open('/tmp/cabecalhos.json', 'w'), ensure_ascii=False)
