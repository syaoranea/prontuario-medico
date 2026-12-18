import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';

export type Papel = 'tecnico' | 'enfermeiro' | 'medico' | 'familia' | 'admin';

export interface PerfilEquipe {
  nome: string;
  papel: Papel;
  ativo: boolean;
}

interface AuthContextType {
  user: User | null;
  perfil: PerfilEquipe | null;
  carregando: boolean;
  erroPerfil: string | null;
  login: (email: string, senha: string) => Promise<void>;
  logout: () => Promise<void>;
  /** true se o papel atual está na lista informada */
  temPapel: (papeis: Papel[]) => boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

/**
 * Registra que esta pessoa abriu o app durante o plantão que está correndo.
 * Um documento por pessoa por plantão: reabrir o app no mesmo turno só move
 * `ultimoEm`. É best-effort — falhar aqui nunca pode impedir o login.
 */
const registrarAcesso = async (uid: string, nome: string) => {
  try {
    const agora = new Date();
    const h = agora.getHours();
    // Diurno 7h–19h; noturno 19h–7h, e de madrugada o plantão é o de ONTEM.
    let turno: 'diurno' | 'noturno';
    const dia = new Date(agora);
    if (h >= 7 && h < 19) {
      turno = 'diurno';
    } else {
      turno = 'noturno';
      if (h < 7) dia.setDate(dia.getDate() - 1);
    }
    const data = `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, '0')}-${String(dia.getDate()).padStart(2, '0')}`;

    const ref = doc(db, 'acessos', `${uid}_${data}_${turno}`);
    const existente = await getDoc(ref);

    await setDoc(
      ref,
      {
        uid,
        nome,
        data,
        turno,
        // `merge` sobrescreve o que for enviado, então primeiroEm só vai na
        // criação — senão todo acesso apagaria a hora em que o plantão começou.
        ...(existente.exists() ? {} : { primeiroEm: agora.toISOString() }),
        ultimoEm: agora.toISOString(),
        atualizadoEm: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (e) {
    console.warn('Não foi possível registrar o acesso:', e);
  }
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [perfil, setPerfil] = useState<PerfilEquipe | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erroPerfil, setErroPerfil] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setErroPerfil(null);

      if (u) {
        // O papel de acesso vive em /membrosEquipe/{uid}.
        try {
          const snap = await getDoc(doc(db, 'membrosEquipe', u.uid));
          if (snap.exists()) {
            const dados = snap.data() as PerfilEquipe;
            if (dados.ativo === false) {
              setPerfil(null);
              setErroPerfil('Seu acesso está desativado. Contate o administrador.');
            } else {
              setPerfil(dados);
              // Carimba a presença no plantão corrente. Só para técnico: é o
              // que alimenta o item automático "acessar aplicativo" na rotina.
              if (dados.papel === 'tecnico') registrarAcesso(u.uid, dados.nome);
            }
          } else {
            setPerfil(null);
            setErroPerfil(
              'Login efetuado, mas não há perfil de equipe cadastrado para este usuário. Contate o administrador.'
            );
          }
        } catch (e) {
          console.error('Erro ao carregar perfil de acesso:', e);
          setPerfil(null);
          setErroPerfil('Não foi possível carregar o perfil de acesso. Tente novamente.');
        }
      } else {
        setPerfil(null);
      }

      setCarregando(false);
    });

    return () => unsub();
  }, []);

  // Aceita e-mail OU celular (sem DDD). Se for celular, resolve para o e-mail
  // pela coleção pública loginTelefone/{celular} = { email } antes de autenticar.
  const login = async (identificador: string, senha: string) => {
    const id = identificador.trim();
    let email = id;
    if (/^\d{6,}$/.test(id)) {
      const snap = await getDoc(doc(db, 'loginTelefone', id));
      if (!snap.exists()) {
        const err: any = new Error('Celular não cadastrado.');
        err.code = 'app/celular-nao-encontrado';
        throw err;
      }
      email = (snap.data() as { email?: string }).email ?? '';
      if (!email) {
        const err: any = new Error('Celular sem e-mail vinculado.');
        err.code = 'app/celular-sem-email';
        throw err;
      }
    }
    await signInWithEmailAndPassword(auth, email.trim(), senha);
  };

  const logout = async () => {
    await signOut(auth);
  };

  const temPapel = (papeis: Papel[]) => !!perfil && papeis.includes(perfil.papel);

  return (
    <AuthContext.Provider value={{ user, perfil, carregando, erroPerfil, login, logout, temPapel }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de um AuthProvider');
  return ctx;
};

// Rótulos amigáveis para exibição.
export const PAPEL_LABEL: Record<Papel, string> = {
  tecnico: 'Técnico de enfermagem',
  enfermeiro: 'Enfermeiro(a)',
  medico: 'Médico(a)',
  familia: 'Família',
  admin: 'Administrador',
};
