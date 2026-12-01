import React, { useRef, useState } from 'react';
import { AlertTriangle, Check, Moon, Paperclip, RefreshCw, Sun, Upload, X } from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuth } from '../config/auth/authContext';
import { useAuditoria } from '../config/auditoria';
import { useFeedback } from '../components/FeedbackProvider';
import { PlantaoEncerrado } from '../interface/interface';
import { formatarDataBR } from '../utils/datas';
import { rotuloTurno } from '../utils/escala';
import { PlantaoPendente } from '../utils/plantao';
import { enviarAnexoPlantao, envioConfigurado } from '../utils/upload';

const MAX_POR_PLANTAO = 5;

interface EnvioLotePlantoesProps {
  pendentes: PlantaoPendente[];
  onFechar: () => void;
  /** Chamado quando pelo menos um plantão foi encerrado, para recarregar. */
  onConcluido: () => void;
}

type Estado = 'parado' | 'enviando' | 'ok' | 'erro';

/**
 * Envia os relatórios de vários plantões pendentes de uma vez.
 *
 * Existe porque quem enxerga a lista de pendências é o admin, e a tela
 * Encerrar Plantão é só do técnico — sem isso o admin via o atraso e não
 * tinha como resolver. Cada plantão recebe os próprios arquivos; o envio é
 * um só, e cada linha mostra o que aconteceu com ela.
 */
const EnvioLotePlantoes: React.FC<EnvioLotePlantoesProps> = ({ pendentes, onFechar, onConcluido }) => {
  const { user, perfil } = useAuth();
  const { registrar } = useAuditoria();
  const { notificar } = useFeedback();

  const [arquivos, setArquivos] = useState<Record<string, File[]>>({});
  const [estado, setEstado] = useState<Record<string, Estado>>({});
  const [erros, setErros] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const [concluiuAlgum, setConcluiuAlgum] = useState(false);

  const inputs = useRef<Record<string, HTMLInputElement | null>>({});

  const chave = (p: PlantaoPendente) => `${p.data}_${p.turno}`;
  const totalArquivos = Object.values(arquivos).reduce((s, a) => s + a.length, 0);
  const comArquivo = pendentes.filter((p) => (arquivos[chave(p)] ?? []).length > 0);

  const escolher = (p: PlantaoPendente, lista: FileList | null) => {
    if (!lista || lista.length === 0) return;
    // Copiar a FileList AQUI, e não dentro do setState: o `input.value = ''`
    // que roda logo depois esvazia a FileList original, e o updater do React
    // só é executado na renderização seguinte — leria uma lista já vazia.
    const escolhidos = Array.from(lista);
    const k = chave(p);
    setArquivos((prev) => {
      const atuais = prev[k] ?? [];
      const espaco = MAX_POR_PLANTAO - atuais.length;
      if (espaco <= 0) return prev;
      return { ...prev, [k]: [...atuais, ...escolhidos.slice(0, espaco)] };
    });
    if ((arquivos[k] ?? []).length >= MAX_POR_PLANTAO) {
      notificar('erro', `Máximo de ${MAX_POR_PLANTAO} anexos por plantão.`);
    }
    setEstado((prev) => ({ ...prev, [k]: 'parado' }));
  };

  const limparPlantao = (p: PlantaoPendente) => {
    const k = chave(p);
    setArquivos((prev) => { const n = { ...prev }; delete n[k]; return n; });
    setEstado((prev) => { const n = { ...prev }; delete n[k]; return n; });
    setErros((prev) => { const n = { ...prev }; delete n[k]; return n; });
  };

  const enviarTudo = async () => {
    if (!user || comArquivo.length === 0) return;
    setEnviando(true);

    let sucessos = 0;
    // Um plantão de cada vez: se um falhar, os outros continuam e a linha dele
    // guarda o motivo. Perder o lote inteiro por causa de um arquivo seria pior.
    for (const p of comArquivo) {
      const k = chave(p);
      setEstado((prev) => ({ ...prev, [k]: 'enviando' }));
      setErros((prev) => { const n = { ...prev }; delete n[k]; return n; });

      try {
        const lista = arquivos[k] ?? [];
        const caminhos: string[] = [];
        for (let i = 0; i < lista.length; i++) {
          caminhos.push(
            await enviarAnexoPlantao(lista[i], {
              data: p.data,
              turno: p.turno,
              tecnicoNome: p.quem || 'equipe',
              indice: i + 1,
            })
          );
        }

        const registro: Omit<PlantaoEncerrado, 'id'> = {
          data: p.data,
          turno: p.turno,
          // Quem fez o plantão é quem estava escalado; quem enviou é o admin.
          tecnicoNome: p.quem || '—',
          encerradoPor: user.uid,
          encerradoEm: new Date().toISOString(),
          anexos: caminhos,
          foraDaEscala: false,
          observacao: `Relatório enviado em lote por ${perfil?.nome ?? 'administrador'}`,
        };
        await setDoc(doc(db, 'plantoes-encerrados', k), registro);
        registrar(
          'criar',
          'plantao',
          k,
          `Plantão ${rotuloTurno(p.turno)} de ${formatarDataBR(p.data)} encerrado em lote · ${caminhos.length} anexo(s)`
        );

        setEstado((prev) => ({ ...prev, [k]: 'ok' }));
        sucessos++;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error('Erro no envio em lote:', k, e);
        setEstado((prev) => ({ ...prev, [k]: 'erro' }));
        setErros((prev) => ({ ...prev, [k]: msg }));
      }
    }

    setEnviando(false);
    if (sucessos > 0) {
      setConcluiuAlgum(true);
      onConcluido();
      notificar('sucesso', `${sucessos} plantão(ões) encerrado(s).`);
    } else {
      notificar('erro', 'Nenhum plantão foi encerrado. Veja o motivo em cada linha.');
    }
  };

  const restantes = pendentes.filter((p) => estado[chave(p)] !== 'ok');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onFechar}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-gray-800">Enviar relatórios em lote</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Anexe o relatório de cada plantão e envie tudo de uma vez.
            </p>
          </div>
          <button onClick={onFechar} className="text-gray-400 hover:text-gray-600 p-1 rounded-lg">
            <X size={18} />
          </button>
        </div>

        {!envioConfigurado() && (
          <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-xs mb-4">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            Envio indisponível no momento. Avise o administrador do sistema.
          </div>
        )}

        {restantes.length === 0 ? (
          <div className="text-center py-10 text-gray-400">
            <Check size={36} className="mx-auto mb-3 text-emerald-500" />
            <p className="text-sm text-gray-600">Nenhum plantão pendente por aqui.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {pendentes.map((p) => {
              const k = chave(p);
              const lista = arquivos[k] ?? [];
              const st = estado[k] ?? 'parado';
              return (
                <div
                  key={k}
                  className={`rounded-xl border p-3 ${
                    st === 'ok' ? 'border-emerald-200 bg-emerald-50'
                      : st === 'erro' ? 'border-red-200 bg-red-50'
                      : 'border-gray-100'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {p.turno === 'diurno'
                      ? <Sun size={14} className="text-amber-500 shrink-0" />
                      : <Moon size={14} className="text-indigo-400 shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800">
                        {formatarDataBR(p.data)} · {rotuloTurno(p.turno)}
                      </p>
                      <p className="text-[11px] text-gray-500 truncate">
                        {p.quem || 'sem escala'}{p.diasAtraso > 0 ? ` · ${p.diasAtraso}d de atraso` : ''}
                      </p>
                    </div>

                    {st === 'ok' ? (
                      <span className="shrink-0 text-xs font-semibold text-emerald-700 flex items-center gap-1">
                        <Check size={14} /> Enviado
                      </span>
                    ) : st === 'enviando' ? (
                      <RefreshCw size={15} className="shrink-0 animate-spin text-primary-600" />
                    ) : (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {lista.length > 0 && (
                          <button onClick={() => limparPlantao(p)} className="p-1 text-gray-400 hover:text-red-500 rounded">
                            <X size={14} />
                          </button>
                        )}
                        <input
                          ref={(el) => { inputs.current[k] = el; }}
                          type="file"
                          accept="image/*,application/pdf"
                          multiple
                          className="hidden"
                          onChange={(e) => { escolher(p, e.target.files); e.target.value = ''; }}
                        />
                        <button
                          onClick={() => inputs.current[k]?.click()}
                          disabled={enviando}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 ${
                            lista.length > 0
                              ? 'bg-primary-50 text-primary-700 border-primary-200 hover:bg-primary-100'
                              : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                          }`}
                        >
                          <Paperclip size={13} />
                          {lista.length > 0 ? `${lista.length}/${MAX_POR_PLANTAO}` : 'Anexar'}
                        </button>
                      </div>
                    )}
                  </div>

                  {lista.length > 0 && st !== 'ok' && (
                    <p className="text-[11px] text-gray-400 mt-1.5 truncate">
                      {lista.map((a) => a.name).join(' · ')}
                    </p>
                  )}

                  {st === 'erro' && erros[k] && (
                    <p className="text-[11px] text-red-700 mt-1.5">{erros[k]}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex gap-3 pt-4 mt-4 border-t border-gray-100">
          <button onClick={onFechar} className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 transition-colors">
            {concluiuAlgum ? 'Fechar' : 'Cancelar'}
          </button>
          <button
            onClick={enviarTudo}
            disabled={enviando || comArquivo.length === 0 || !envioConfigurado()}
            className="flex-1 px-4 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {enviando
              ? <><RefreshCw size={15} className="animate-spin" /> Enviando…</>
              : <><Upload size={15} /> Enviar {comArquivo.length > 0 ? `${comArquivo.length} plantão(ões)` : 'tudo'}</>}
          </button>
        </div>

        {comArquivo.length > 0 && !enviando && (
          <p className="text-[11px] text-gray-400 text-center mt-2">
            {totalArquivos} arquivo(s) em {comArquivo.length} plantão(ões)
          </p>
        )}
      </div>
    </div>
  );
};

export default EnvioLotePlantoes;
