import { RegistroFecal } from '../interface/interface';
import { isoDe } from './escala';

/**
 * Escala de Bristol — classificação clínica padrão da consistência das fezes.
 * Os sete tipos e o que cada faixa indica são da própria escala; a leitura do
 * que fazer com isso é da enfermeira, não do app.
 */
export interface TipoBristol {
  tipo: number;
  nome: string;
  descricao: string;
  faixa: 'constipacao' | 'ideal' | 'diarreia';
  cor: string;
}

export const BRISTOL: TipoBristol[] = [
  { tipo: 1, nome: 'Tipo 1', descricao: 'Caroços duros e separados, como nozes. Difícil de passar', faixa: 'constipacao', cor: 'bg-red-100 text-red-700 border-red-200' },
  { tipo: 2, nome: 'Tipo 2', descricao: 'Em forma de salsicha, mas segmentada', faixa: 'constipacao', cor: 'bg-orange-100 text-orange-700 border-orange-200' },
  { tipo: 3, nome: 'Tipo 3', descricao: 'Como uma salsicha, com rachaduras na superfície', faixa: 'ideal', cor: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  { tipo: 4, nome: 'Tipo 4', descricao: 'Como uma salsicha ou cobra, lisa e macia', faixa: 'ideal', cor: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  { tipo: 5, nome: 'Tipo 5', descricao: 'Pedaços macios com bordas nítidas, fácil de passar', faixa: 'diarreia', cor: 'bg-amber-100 text-amber-700 border-amber-200' },
  { tipo: 6, nome: 'Tipo 6', descricao: 'Pedaços fofos e esfarrapados, com bordas irregulares. Pastosa', faixa: 'diarreia', cor: 'bg-orange-100 text-orange-700 border-orange-200' },
  { tipo: 7, nome: 'Tipo 7', descricao: 'Aquosa, sem pedaços sólidos. Totalmente líquida', faixa: 'diarreia', cor: 'bg-red-100 text-red-700 border-red-200' },
];

export const bristolDe = (tipo?: number) => BRISTOL.find((b) => b.tipo === tipo);

export const FAIXA_LABEL: Record<TipoBristol['faixa'], string> = {
  constipacao: 'Tendência a constipação',
  ideal: 'Dentro do ideal',
  diarreia: 'Tendência a diarreia',
};

export const QUANTIDADE_LABEL: Record<NonNullable<RegistroFecal['quantidade']>, string> = {
  pequena: 'Pequena',
  media: 'Média',
  grande: 'Grande',
};

export const ESFORCO_LABEL: Record<NonNullable<RegistroFecal['esforco']>, string> = {
  sem: 'Sem esforço',
  pouco: 'Pouco esforço',
  muito: 'Muito esforço',
};

/** Como o dia aparece no calendário. */
export type StatusDiaFecal = 'evacuou' | 'sem-evacuacao' | 'sem-registro' | 'futuro';

export const CORES_DIA: Record<StatusDiaFecal, { ponto: string; label: string }> = {
  evacuou: { ponto: 'bg-emerald-500', label: 'Houve evacuação' },
  'sem-evacuacao': { ponto: 'bg-amber-500', label: 'Registrado: não houve' },
  'sem-registro': { ponto: 'bg-gray-200', label: 'Sem registro' },
  futuro: { ponto: 'bg-transparent', label: 'Ainda não chegou' },
};

/** Agrupa os registros por data, do mais recente para o mais antigo no dia. */
export const porData = (registros: RegistroFecal[]): Record<string, RegistroFecal[]> => {
  const mapa: Record<string, RegistroFecal[]> = {};
  registros.forEach((r) => {
    (mapa[r.data] = mapa[r.data] || []).push(r);
  });
  Object.values(mapa).forEach((lista) => lista.sort((a, b) => (a.hora || '').localeCompare(b.hora || '')));
  return mapa;
};

export const statusDoDia = (doDia: RegistroFecal[] | undefined, dataISO: string, hojeISO: string): StatusDiaFecal => {
  if (dataISO > hojeISO) return 'futuro';
  if (!doDia || doDia.length === 0) return 'sem-registro';
  return doDia.some((r) => r.houve) ? 'evacuou' : 'sem-evacuacao';
};

/**
 * Dias completos desde a última evacuação registrada. null quando ainda não há
 * nenhuma — é um contador de fato, não um alerta clínico: o limite do que é
 * aceitável quem define é a enfermeira.
 */
export const diasSemEvacuar = (registros: RegistroFecal[], agora: Date = new Date()): number | null => {
  const comEvacuacao = registros.filter((r) => r.houve && r.data).map((r) => r.data).sort();
  const ultima = comEvacuacao[comEvacuacao.length - 1];
  if (!ultima) return null;

  const [a, m, d] = ultima.split('-').map(Number);
  if (!a) return null;
  const base = new Date(a, m - 1, d);
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  return Math.max(0, Math.round((hoje.getTime() - base.getTime()) / 86400000));
};

/** Data da última evacuação registrada, ou null. */
export const ultimaEvacuacao = (registros: RegistroFecal[]): string | null => {
  const datas = registros.filter((r) => r.houve && r.data).map((r) => r.data).sort();
  return datas[datas.length - 1] ?? null;
};

/** Resumo dos últimos N dias, para a faixa de estatísticas da tela. */
export const resumoPeriodo = (registros: RegistroFecal[], dias: number, agora: Date = new Date()) => {
  const inicio = new Date(agora);
  inicio.setDate(inicio.getDate() - (dias - 1));
  const inicioISO = isoDe(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
  const hojeISO = isoDe(agora.getFullYear(), agora.getMonth(), agora.getDate());

  const noPeriodo = registros.filter((r) => r.data >= inicioISO && r.data <= hojeISO);
  const evacuacoes = noPeriodo.filter((r) => r.houve);
  const diasComEvacuacao = new Set(evacuacoes.map((r) => r.data)).size;
  const bristols = evacuacoes.map((r) => r.bristol).filter((b): b is number => !!b);

  return {
    dias,
    evacuacoes: evacuacoes.length,
    diasComEvacuacao,
    diasSemRegistro: dias - new Set(noPeriodo.map((r) => r.data)).size,
    bristolMedio: bristols.length ? Math.round((bristols.reduce((s, b) => s + b, 0) / bristols.length) * 10) / 10 : null,
  };
};
