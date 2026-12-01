import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen, ChevronLeft, ChevronRight, Plus, RefreshCw, Trash2, X, Clock, AlertTriangle, Check,
} from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, getDocs } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuth } from '../config/auth/authContext';
import { useAuditoria } from '../config/auditoria';
import { useFeedback } from '../components/FeedbackProvider';
import { useConfirm } from '../components/ConfirmProvider';
import { RegistroFecal } from '../interface/interface';
import { formatarDataBR } from '../utils/datas';
import { isoDe } from '../utils/escala';
import {
  BRISTOL, CORES_DIA, ESFORCO_LABEL, FAIXA_LABEL, QUANTIDADE_LABEL,
  bristolDe, diasSemEvacuar, porData, resumoPeriodo, statusDoDia, ultimaEvacuacao,
} from '../utils/fecal';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const FORM_VAZIO = {
  houve: true,
  hora: '',
  bristol: 4,
  quantidade: 'media' as NonNullable<RegistroFecal['quantidade']>,
  esforco: 'sem' as NonNullable<RegistroFecal['esforco']>,
  observacao: '',
};

const Diario: React.FC = () => {
  const { user, perfil, temPapel } = useAuth();
  const { registrar } = useAuditoria();
  const { notificar } = useFeedback();
  const { confirmar } = useConfirm();

  const podeRegistrar = temPapel(['tecnico', 'enfermeiro', 'medico', 'admin']);

  const [registros, setRegistros] = useState<RegistroFecal[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const hoje = new Date();
  const hojeISO = isoDe(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const [refMes, setRefMes] = useState(new Date(hoje.getFullYear(), hoje.getMonth(), 1));

  const [diaSel, setDiaSel] = useState<string | null>(null);
  const [form, setForm] = useState(FORM_VAZIO);
  const [formAberto, setFormAberto] = useState(false);

  // ── Carregamento ────────────────────────────────────────────────────────────
  const carregar = async () => {
    setCarregando(true);
    try {
      const snap = await getDocs(collection(db, 'diario-fecal'));
      setRegistros(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RegistroFecal, 'id'>) })));
    } catch (e) {
      console.error('Erro ao carregar o diário:', e);
      notificar('erro', 'Não foi possível carregar o diário.');
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregar();
  }, []);

  // ── Derivados ───────────────────────────────────────────────────────────────
  const mapa = useMemo(() => porData(registros), [registros]);
  const semEvacuar = useMemo(() => diasSemEvacuar(registros, hoje), [registros]);
  const ultima = useMemo(() => ultimaEvacuacao(registros), [registros]);
  const resumo = useMemo(() => resumoPeriodo(registros, 30, hoje), [registros]);

  const doDiaSel = diaSel ? mapa[diaSel] ?? [] : [];

  // ── Ações ───────────────────────────────────────────────────────────────────
  const abrirDia = (dataISO: string) => {
    setDiaSel(dataISO);
    setFormAberto(false);
    setForm({ ...FORM_VAZIO, hora: dataISO === hojeISO ? new Date().toTimeString().slice(0, 5) : '' });
  };

  const salvar = async () => {
    if (!diaSel || !user) return;
    setSalvando(true);
    try {
      // O Firestore rejeita undefined: campos de evacuação só vão quando houve.
      const novo: Omit<RegistroFecal, 'id'> = {
        data: diaSel,
        hora: form.houve ? form.hora : '',
        houve: form.houve,
        observacao: form.observacao.trim(),
        registradoPor: user.uid,
        registradoPorNome: perfil?.nome ?? '—',
        criadoEm: new Date().toISOString(),
        ...(form.houve
          ? { bristol: Number(form.bristol), quantidade: form.quantidade, esforco: form.esforco }
          : {}),
      };
      const ref = await addDoc(collection(db, 'diario-fecal'), novo);
      setRegistros((prev) => [...prev, { id: ref.id, ...novo }]);
      registrar(
        'criar',
        'diario-fecal',
        ref.id,
        form.houve
          ? `Evacuação · ${formatarDataBR(diaSel)} ${form.hora} · Bristol ${form.bristol}`
          : `Sem evacuação · ${formatarDataBR(diaSel)}`
      );
      notificar('sucesso', 'Registro salvo.');
      setFormAberto(false);
      setForm({ ...FORM_VAZIO, hora: new Date().toTimeString().slice(0, 5) });
    } catch (e) {
      console.error('Erro ao salvar registro:', e);
      notificar('erro', 'Não foi possível salvar o registro.');
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async (r: RegistroFecal) => {
    const ok = await confirmar({
      titulo: 'Excluir registro',
      mensagem: `Excluir o registro de ${formatarDataBR(r.data)}${r.hora ? ` às ${r.hora}` : ''}?`,
      textoConfirmar: 'Excluir',
      destrutivo: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'diario-fecal', r.id));
      setRegistros((prev) => prev.filter((x) => x.id !== r.id));
      registrar('excluir', 'diario-fecal', r.id, `${formatarDataBR(r.data)} ${r.hora}`);
      notificar('sucesso', 'Registro excluído.');
    } catch (e) {
      console.error('Erro ao excluir registro:', e);
      notificar('erro', 'Não foi possível excluir.');
    }
  };

  // ── Calendário ──────────────────────────────────────────────────────────────
  const ano = refMes.getFullYear();
  const mes = refMes.getMonth();
  const diasNoMes = new Date(ano, mes + 1, 0).getDate();
  const primeiroWeekday = new Date(ano, mes, 1).getDay();
  const celulas: (number | null)[] = [
    ...Array(primeiroWeekday).fill(null),
    ...Array.from({ length: diasNoMes }, (_, i) => i + 1),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
          <BookOpen size={24} className="text-primary-600" /> Diário
        </h1>
        <p className="text-gray-500 text-sm">
          Registro de evacuação. Toque num dia do calendário para ver ou lançar.
        </p>
      </div>

      {/* Faixa de resumo */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className={`rounded-xl border p-3 ${semEvacuar !== null && semEvacuar >= 3 ? 'border-amber-300 bg-amber-50' : 'border-gray-100 bg-white'}`}>
          <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold">Sem evacuar</p>
          <p className={`text-2xl font-extrabold mt-0.5 ${semEvacuar !== null && semEvacuar >= 3 ? 'text-amber-600' : 'text-gray-800'}`}>
            {semEvacuar === null ? '—' : `${semEvacuar}d`}
          </p>
          <p className="text-[11px] text-gray-400">
            {ultima ? `última em ${formatarDataBR(ultima)}` : 'nenhum registro ainda'}
          </p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-white p-3">
          <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold">Em 30 dias</p>
          <p className="text-2xl font-extrabold mt-0.5 text-gray-800">{resumo.evacuacoes}</p>
          <p className="text-[11px] text-gray-400">{resumo.diasComEvacuacao} dia(s) com registro</p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-white p-3">
          <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold">Bristol médio</p>
          <p className="text-2xl font-extrabold mt-0.5 text-gray-800">{resumo.bristolMedio ?? '—'}</p>
          <p className="text-[11px] text-gray-400">
            {resumo.bristolMedio ? FAIXA_LABEL[BRISTOL[Math.round(resumo.bristolMedio) - 1]?.faixa ?? 'ideal'] : 'sem dados'}
          </p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-white p-3">
          <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold">Dias em branco</p>
          <p className="text-2xl font-extrabold mt-0.5 text-gray-800">{resumo.diasSemRegistro}</p>
          <p className="text-[11px] text-gray-400">nos últimos 30 dias</p>
        </div>
      </div>

      {/* Calendário */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-gray-100">
          <button onClick={() => setRefMes(new Date(ano, mes - 1, 1))} className="p-2 rounded-lg hover:bg-gray-100 text-gray-500">
            <ChevronLeft size={18} />
          </button>
          <h2 className="text-lg font-semibold text-gray-800">{MESES[mes]} {ano}</h2>
          <button onClick={() => setRefMes(new Date(ano, mes + 1, 1))} className="p-2 rounded-lg hover:bg-gray-100 text-gray-500">
            <ChevronRight size={18} />
          </button>
        </div>

        {carregando ? (
          <div className="flex items-center justify-center py-16 text-gray-400">
            <RefreshCw size={20} className="animate-spin mr-2" /> Carregando...
          </div>
        ) : (
          <div className="p-2 sm:p-4">
            <div className="grid grid-cols-7 gap-1 mb-1">
              {DIAS_SEMANA.map((d) => (
                <div key={d} className="text-center text-[11px] font-semibold text-gray-400 uppercase py-1">{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {celulas.map((dia, idx) => {
                if (dia === null) return <div key={`b${idx}`} />;
                const dataISO = isoDe(ano, mes, dia);
                const doDia = mapa[dataISO];
                const st = statusDoDia(doDia, dataISO, hojeISO);
                const ehHoje = dataISO === hojeISO;
                const qtd = (doDia ?? []).filter((r) => r.houve).length;
                return (
                  <button
                    key={dataISO}
                    onClick={() => abrirDia(dataISO)}
                    title={`${formatarDataBR(dataISO)} — ${CORES_DIA[st].label}`}
                    className={`min-h-[56px] rounded-lg p-1 flex flex-col items-center justify-start gap-1 border transition-colors ${
                      ehHoje ? 'border-primary-400 bg-primary-50/40' : 'border-gray-100 hover:bg-gray-50'
                    }`}
                  >
                    <span className={`text-xs font-semibold ${ehHoje ? 'text-primary-600' : 'text-gray-500'}`}>{dia}</span>
                    {st !== 'futuro' && <span className={`w-2.5 h-2.5 rounded-full ${CORES_DIA[st].ponto}`} />}
                    {qtd > 1 && <span className="text-[10px] font-bold text-emerald-600 leading-none">{qtd}x</span>}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500 mt-3 px-1">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> evacuou</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> registrado: não houve</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-gray-200" /> sem registro</span>
            </div>
          </div>
        )}
      </div>

      {/* Modal do dia */}
      {diaSel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setDiaSel(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-gray-800">{formatarDataBR(diaSel)}</h2>
                <p className="text-xs text-gray-400">
                  {doDiaSel.length === 0 ? 'Nenhum registro' : `${doDiaSel.length} registro(s)`}
                </p>
              </div>
              <button onClick={() => setDiaSel(null)} className="text-gray-400 hover:text-gray-600 p-1 rounded-lg">
                <X size={18} />
              </button>
            </div>

            {/* Registros do dia */}
            <div className="space-y-2">
              {doDiaSel.map((r) => {
                const b = bristolDe(r.bristol);
                return (
                  <div key={r.id} className={`rounded-xl border p-3 ${r.houve ? 'border-gray-100' : 'border-amber-200 bg-amber-50'}`}>
                    <div className="flex items-start gap-2">
                      <div className="flex-1 min-w-0">
                        {r.houve ? (
                          <>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-gray-800 flex items-center gap-1">
                                <Clock size={13} className="text-gray-400" /> {r.hora || '--:--'}
                              </span>
                              {b && (
                                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${b.cor}`}>
                                  Bristol {b.tipo}
                                </span>
                              )}
                            </div>
                            {b && <p className="text-xs text-gray-500 mt-1">{b.descricao}</p>}
                            <p className="text-[11px] text-gray-400 mt-1">
                              {r.quantidade ? QUANTIDADE_LABEL[r.quantidade] : '—'}
                              {r.esforco ? ` · ${ESFORCO_LABEL[r.esforco]}` : ''}
                            </p>
                          </>
                        ) : (
                          <p className="text-sm font-semibold text-amber-700 flex items-center gap-1.5">
                            <AlertTriangle size={14} /> Dia sem evacuação
                          </p>
                        )}
                        {r.observacao && <p className="text-sm text-gray-700 mt-1.5 whitespace-pre-line">{r.observacao}</p>}
                        <p className="text-[11px] text-gray-400 mt-1.5">por {r.registradoPorNome}</p>
                      </div>
                      {podeRegistrar && (
                        <button onClick={() => excluir(r)} className="shrink-0 p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Novo registro */}
            {podeRegistrar && !formAberto && (
              <button
                onClick={() => setFormAberto(true)}
                className="w-full mt-3 flex items-center justify-center gap-2 py-2.5 border-2 border-dashed border-gray-200 rounded-xl text-sm text-gray-500 hover:border-primary-300 hover:text-primary-600 transition-colors"
              >
                <Plus size={16} /> Novo registro
              </button>
            )}

            {podeRegistrar && formAberto && (
              <div className="mt-4 pt-4 border-t border-gray-100 space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { v: true, label: 'Houve evacuação' },
                    { v: false, label: 'Não houve' },
                  ].map((op) => (
                    <button
                      key={String(op.v)}
                      onClick={() => setForm((f) => ({ ...f, houve: op.v }))}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        form.houve === op.v
                          ? op.v ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-amber-500 text-white border-amber-500'
                          : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {op.label}
                    </button>
                  ))}
                </div>

                {form.houve && (
                  <>
                    <div>
                      <label className="text-xs font-medium text-gray-500 block mb-1">Horário</label>
                      <input
                        type="time"
                        value={form.hora}
                        onChange={(e) => setForm((f) => ({ ...f, hora: e.target.value }))}
                        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-medium text-gray-500 block mb-1.5">
                        Escala de Bristol — consistência
                      </label>
                      <div className="space-y-1.5">
                        {BRISTOL.map((b) => (
                          <button
                            key={b.tipo}
                            onClick={() => setForm((f) => ({ ...f, bristol: b.tipo }))}
                            className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                              form.bristol === b.tipo ? `${b.cor} font-semibold` : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                            }`}
                          >
                            <span className="flex items-center gap-1.5">
                              {form.bristol === b.tipo && <Check size={12} />}
                              <b>Tipo {b.tipo}</b> — {b.descricao}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-medium text-gray-500 block mb-1">Quantidade</label>
                        <select
                          value={form.quantidade}
                          onChange={(e) => setForm((f) => ({ ...f, quantidade: e.target.value as typeof f.quantidade }))}
                          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                        >
                          {(Object.keys(QUANTIDADE_LABEL) as (keyof typeof QUANTIDADE_LABEL)[]).map((k) => (
                            <option key={k} value={k}>{QUANTIDADE_LABEL[k]}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-medium text-gray-500 block mb-1">Esforço</label>
                        <select
                          value={form.esforco}
                          onChange={(e) => setForm((f) => ({ ...f, esforco: e.target.value as typeof f.esforco }))}
                          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                        >
                          {(Object.keys(ESFORCO_LABEL) as (keyof typeof ESFORCO_LABEL)[]).map((k) => (
                            <option key={k} value={k}>{ESFORCO_LABEL[k]}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="text-xs font-medium text-gray-500 block mb-1">Observação</label>
                  <textarea
                    rows={2}
                    value={form.observacao}
                    onChange={(e) => setForm((f) => ({ ...f, observacao: e.target.value }))}
                    placeholder="Ex: após supositório, com desconforto..."
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>

                <div className="flex gap-3">
                  <button onClick={() => setFormAberto(false)} className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 transition-colors">
                    Cancelar
                  </button>
                  <button
                    onClick={salvar}
                    disabled={salvando}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition-colors disabled:opacity-50 flex items-center justify-center"
                  >
                    {salvando ? <RefreshCw size={15} className="animate-spin" /> : 'Salvar'}
                  </button>
                </div>
              </div>
            )}

            {!podeRegistrar && doDiaSel.length === 0 && (
              <p className="text-sm text-gray-400 py-4 text-center">Nada registrado neste dia.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Diario;
