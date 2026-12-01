/**
 * Envio de anexo de plantão para o S3.
 *
 * São dois passos: pedir a URL pré-assinada ao API Gateway e mandar o arquivo
 * direto ao bucket. O segundo não passa pela Lambda, então uma falha ali não
 * aparece em log nenhum — por isso cada passo tem mensagem própria, com a
 * causa mais provável junto.
 */

const S3_UPLOAD_URL = import.meta.env.VITE_S3_UPLOAD_URL as string | undefined;

export const envioConfigurado = () => !!S3_UPLOAD_URL;

export interface DestinoAnexo {
  data: string;   // ISO do plantão
  turno: string;  // diurno | noturno
  tecnicoNome: string;
  indice: number; // 1º, 2º... anexo daquele plantão
}

/** Sobe um arquivo e devolve o caminho dele no bucket. */
export const enviarAnexoPlantao = async (arquivo: File, destino: DestinoAnexo): Promise<string> => {
  if (!S3_UPLOAD_URL) throw new Error('Envio indisponível. Avise o administrador.');

  const contentType = arquivo.type || 'image/jpeg';
  const extensao = contentType.includes('pdf') ? 'pdf' : 'jpg';
  const nomeArquivo =
    `relatorios-plantao/${destino.data}_${destino.turno}` +
    `_${(destino.tecnicoNome || 'tecnico').replace(/\s+/g, '-')}_${destino.indice}` +
    `_${Date.now()}.${extensao}`;

  let resp: Response;
  try {
    resp = await fetch(S3_UPLOAD_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: nomeArquivo, contentType, tecnico: destino.tecnicoNome }),
    });
  } catch {
    throw new Error('Não foi possível falar com o servidor de envio. Se a internet está boa, é bloqueio de CORS no API Gateway.');
  }
  if (!resp.ok) throw new Error(`O servidor de envio respondeu ${resp.status}.`);

  const dados = await resp.json().catch(() => ({} as Record<string, string>));
  const uploadUrl: string | undefined = dados.uploadUrl || dados.url;
  if (!uploadUrl) throw new Error('O servidor respondeu, mas não mandou o endereço de upload (uploadUrl).');

  let up: Response;
  try {
    up = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: arquivo });
  } catch {
    throw new Error('O arquivo não chegou ao armazenamento. Quase sempre é CORS do bucket S3 não liberado para este aplicativo.');
  }
  if (!up.ok) throw new Error(`O armazenamento recusou o arquivo (${up.status}).`);

  return nomeArquivo;
};
