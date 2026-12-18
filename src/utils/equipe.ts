import { collection, getDocs } from 'firebase/firestore';
import { db } from '../config/firebase';
import { MembroEquipe, Tecnico } from '../interface/interface';
import { normalizarNome } from './texto';

/**
 * Base única de pessoas.
 *
 * Antes havia duas: `membrosEquipe` (login e papel) e `tecnicos` (COREN, turno
 * preferencial). A mesma pessoa existia duas vezes, com ids diferentes, e o app
 * casava as duas **pelo nome** — o que quebrava com grafia diferente ou cadastro
 * duplicado. Agora `membrosEquipe` é a base, e quem tem papel `tecnico` é
 * plantonista.
 *
 * `tecnicos` continua sendo lida, mas só para uma coisa: traduzir os ids antigos
 * que já estão gravados em `escala`, `folgas` e `trocas`. Nada novo é escrito lá.
 */

export interface EquipeCarregada {
  membros: MembroEquipe[];
  /** Quem é plantonista: papel `tecnico` e ativo. */
  tecnicos: MembroEquipe[];
  /** id antigo da coleção `tecnicos` → uid do membro, casado por nome. */
  idLegado: Record<string, string>;
  /** Ids da coleção `tecnicos` que não acharam par em `membrosEquipe`. */
  legadosOrfaos: Tecnico[];
}

export const carregarEquipe = async (): Promise<EquipeCarregada> => {
  const [snapMembros, snapLegado] = await Promise.all([
    getDocs(collection(db, 'membrosEquipe')),
    getDocs(collection(db, 'tecnicos')),
  ]);

  const membros: MembroEquipe[] = snapMembros.docs
    .map((d) => ({ uid: d.id, ...(d.data() as Omit<MembroEquipe, 'uid'>) }))
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

  const porNome = new Map<string, string>();
  membros.forEach((m) => {
    const chave = normalizarNome(m.nome);
    if (chave && !porNome.has(chave)) porNome.set(chave, m.uid);
  });

  const idLegado: Record<string, string> = {};
  const legadosOrfaos: Tecnico[] = [];
  snapLegado.docs.forEach((d) => {
    const t = { id: d.id, ...(d.data() as Omit<Tecnico, 'id'>) };
    const uid = porNome.get(normalizarNome(t.nome));
    if (uid) idLegado[t.id] = uid;
    else legadosOrfaos.push(t);
  });

  return {
    membros,
    tecnicos: membros.filter((m) => m.papel === 'tecnico' && m.ativo !== false),
    idLegado,
    legadosOrfaos,
  };
};

/**
 * Resolve um id gravado em escala/folga/troca para o uid atual.
 * Id novo já é uid e passa direto; id antigo é traduzido pelo mapa.
 */
export const resolverId = (id: string, idLegado: Record<string, string>) => idLegado[id] ?? id;

/** Nome a exibir para um uid, com fallback no que estiver gravado no registro. */
export const nomeDe = (uid: string, membros: MembroEquipe[], fallback = '') =>
  membros.find((m) => m.uid === uid)?.nome ?? fallback;

export const TURNO_PREFERENCIAL_LABEL: Record<NonNullable<MembroEquipe['turnoPreferencial']>, string> = {
  manha: 'Manhã',
  noite: 'Noite',
  ambos: 'Ambos',
};

// ── Compatibilidade com os ids antigos ───────────────────────────────────────
// Escala, folgas e trocas já gravadas apontam para ids da coleção `tecnicos`.
// Em vez de reescrever esses documentos (migração arriscada em dado de
// produção), traduzimos na LEITURA: tudo que entra na tela já vem em uid, e o
// resto do app não precisa saber que existiu um id antigo.

export const normalizarEscala = <T extends { id: string; tecnicoId?: string }>(
  e: T,
  idLegado: Record<string, string>
): T => ({ ...e, tecnicoId: resolverId(e.tecnicoId || e.id, idLegado) });

export const normalizarFolga = <T extends { tecnicoId: string; cobertoPor?: string }>(
  f: T,
  idLegado: Record<string, string>
): T => ({
  ...f,
  tecnicoId: resolverId(f.tecnicoId, idLegado),
  ...(f.cobertoPor ? { cobertoPor: resolverId(f.cobertoPor, idLegado) } : {}),
});

export const normalizarTroca = <T extends { origemTecnicoId: string; destinoTecnicoId: string }>(
  t: T,
  idLegado: Record<string, string>
): T => ({
  ...t,
  origemTecnicoId: resolverId(t.origemTecnicoId, idLegado),
  destinoTecnicoId: resolverId(t.destinoTecnicoId, idLegado),
});
