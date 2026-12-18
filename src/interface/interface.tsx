export interface Agendamento {
  id: string;
  tipo: 'consulta' | 'exame' | 'procedimento' | 'medicamento';
  titulo: string;
  data: string;
  hora: string;
  duracao: string;
  local: string;
  endereco: string;
  profissional: string;
  especialidade: string;
  observacoes: string;
  status: 'agendado' | 'confirmado' | 'realizado' | 'cancelado' | 'pendente';
  prioridade: string;
  mensagem?: string;
}

export interface Metrica {
  id: string;
  nome: string;
  descricao: string;
  unidade: string;
  corGrafico: string;
  meta?: {
    min?: number;
    max?: number;
    alvo?: number;
  };
  registros: MetricaData[];
  ultimaAtualizacao: string;
}

export interface MetricaData {
  id?: string;
  data: string;
  valor: number;
}

export interface Medicamento {
  id: string;
  nome: string;
  dosagem: string;
  instrucoes: string;
  frequencia: string;
  horarios: string[];
  inicio: string;
  fim: string | null;
  estoque: number;
  medico: string;
  status: 'ativo' | 'pausado' | 'finalizado';
}

export interface Profissional {
  id: string;
  nome: string;
  tipo: 'Médico' | 'Fisioterapeuta' | 'Enfermeiro' | 'Cuidador';
  especialidade?: string;
  registro?: string; // CRM, COREN, etc
  contato: string;
  email?: string;
  pix?: string;
  foto?: string;
}

/**
 * Base única de pessoas: acesso e dados operacionais no mesmo documento,
 * em `membrosEquipe/{uid}`. Quem tem papel `tecnico` é plantonista, e aí os
 * campos de COREN e turno preferencial passam a valer.
 */
export interface MembroEquipe {
  uid: string;
  nome: string;
  papel: 'tecnico' | 'enfermeiro' | 'medico' | 'familia' | 'admin';
  ativo: boolean;
  email?: string;
  celular?: string; // sem DDD
  // ── Só para papel `tecnico` ──
  registro?: string; // COREN
  turnoPreferencial?: 'manha' | 'noite' | 'ambos';
}

/**
 * @deprecated Coleção `tecnicos`, substituída por `membrosEquipe`. Continua
 * sendo lida só para traduzir os ids antigos gravados em escala, folgas e
 * trocas — nada novo é escrito nela.
 */
export interface Tecnico {
  id: string;
  nome: string;
  telefone?: string;
  registro?: string; // COREN
  turnoPreferencial?: 'manha' | 'noite' | 'ambos';
  ativo: boolean;
}

export interface RotinaItem {
  id: string;
  turno: 'manha' | 'noite';
  secao: string;
  horario: string;
  descricao: string;
  responsavel: 'tecnico' | 'enfermeiro' | 'paciente' | 'fisioterapeuta' | 'urgencia';
  ordem: number;
  ativo: boolean;
  /**
   * Rotina esporádica: de quantos em quantos dias a tarefa se repete
   * (7, 15 ou 30). 0 ou ausente = tarefa de todo dia.
   */
  periodicidade?: number;
  /** Data (YYYY-MM-DD) do último plantão em que a tarefa foi concluída. */
  ultimaConclusao?: string;
  /**
   * Marcação automática: em vez da técnica marcar, o app verifica um fato.
   * `acesso` = alguém da equipe abriu o app durante aquele plantão.
   * `relatorio` = o relatório foi enviado em Encerrar Plantão.
   * Ausente = detecta pela descrição (itens antigos); `nenhum` = manual.
   */
  autoCheck?: 'acesso' | 'relatorio' | 'nenhum';
}

/**
 * Registro de que alguém abriu o app durante um plantão. Um documento por
 * pessoa por plantão (`{uid}_{data}_{turno}`), gravado no login. É o que
 * permite marcar sozinho o item "acessar aplicativo para visualizar rotina".
 */
export interface AcessoApp {
  id: string;
  uid: string;
  nome: string;
  data: string;  // ISO do plantão
  turno: 'diurno' | 'noturno';
  primeiroEm: string;
  ultimoEm: string;
}

export interface ItemExecucao {
  rotinaItemId: string;
  concluido: boolean;
  observacao: string;
  horarioConcluido?: string;
  /**
   * Dupla checagem: a técnica marca `concluido`, o admin confere depois.
   * São dois carimbos independentes — conferir não altera o que ela marcou,
   * e salvar o checklist de novo não apaga a conferência.
   */
  conferido?: boolean;
  conferidoPor?: string;
  conferidoEm?: string;
}

/**
 * Uma linha do diário fecal. Cada evacuação é um registro próprio, porque pode
 * haver mais de uma no mesmo dia. Um registro com `houve: false` é a afirmação
 * explícita de que o dia passou sem evacuação — diferente de simplesmente não
 * ter ninguém registrado nada, que é o que acontece quando o dia é esquecido.
 */
export interface RegistroFecal {
  id: string;
  data: string;  // ISO (YYYY-MM-DD)
  hora: string;  // HH:MM (vazio quando houve = false)
  houve: boolean;
  /** Escala de Bristol, 1 a 7. Só quando houve evacuação. */
  bristol?: number;
  quantidade?: 'pequena' | 'media' | 'grande';
  esforco?: 'sem' | 'pouco' | 'muito';
  observacao?: string;
  registradoPor: string;
  registradoPorNome: string;
  criadoEm: string;
}

/**
 * Registro de um plantão encerrado. O id é `{data}_{turno}`, então um plantão
 * só pode ser encerrado uma vez — reenviar substitui o registro em vez de
 * duplicar a linha do calendário.
 */
export interface PlantaoEncerrado {
  id: string;
  data: string; // ISO (YYYY-MM-DD)
  turno: 'diurno' | 'noturno';
  tecnicoNome: string;
  /** uid de quem encerrou (membrosEquipe). */
  encerradoPor: string;
  encerradoEm: string; // ISO completo
  /** Caminhos dos anexos no S3, na ordem em que foram enviados. */
  anexos: string[];
  /** Encerrou um plantão que, pela escala, não era dele. */
  foraDaEscala?: boolean;
  observacao?: string;
}

/** Item de consumo do home care (sonda, luva, pró-pé, soro...). */
export interface Suprimento {
  id: string;
  nome: string;
  categoria: 'material' | 'medicamento' | 'higiene';
  /** Unidade de consumo: 'un', 'pc', 'bolsa', 'ampola'... */
  unidade: string;
  /** Embalagem de compra, quando o item vem em caixa/pacote. */
  unidadeCompra?: string;
  /** Quantas unidades vêm em cada embalagem de compra. */
  qtdPorEmbalagem?: number;
  /** Quantidade consumida por dia — base da baixa automática (fase 2). */
  consumoDiario: number;
  /** Avisar quando faltarem menos que estes dias de estoque. */
  alertaDias: number;
  ativo: boolean;
}

/**
 * Livro-razão do estoque: o saldo é a SOMA dos movimentos, nunca um campo
 * sobrescrito. `quantidade` é sempre assinada (entra positivo, sai negativo).
 * Movimento é imutável — erro se corrige com outro movimento.
 */
export interface MovimentoSuprimento {
  id: string;
  suprimentoId: string;
  tipo: 'entrada' | 'consumo' | 'ajuste' | 'contagem';
  quantidade: number;
  data: string; // YYYY-MM-DD
  origem: 'automatico' | 'manual' | 'dispensacao';
  quem: string;
  quemNome: string;
  criadoEm: string;
  observacao?: string;
}

export interface RotinaExecucao {
  id: string;
  data: string; // YYYY-MM-DD
  turno: 'manha' | 'noite';
  auxiliar: string;
  itens: ItemExecucao[];
  observacaoGeral: string;
  criadoEm: string;
  atualizadoEm: string;
  /** Quando a técnica fechou o card de parabéns do plantão 100% (ISO). */
  parabensVistoEm?: string;
  /**
   * Quem já deu baixa no alerta de observação deste plantão: uid → data ISO.
   * É por pessoa de propósito — a observação é lida por admin, família e
   * gestão, e uma não pode fazer o aviso sumir para as outras.
   */
  lidaPor?: Record<string, string>;
}