import React, { useEffect } from 'react';
import { Clock3, ArrowUpRight } from 'lucide-react';

/** A neutral holding page until the institutional website is developed. */
export default function SiteHome() {
  useEffect(() => { document.title = 'WF Ponto'; }, []);
  return <main className="min-h-screen bg-background text-foreground flex items-center justify-center px-6 py-16">
    <div className="w-full max-w-xl rounded-2xl border border-border bg-card p-8 shadow-sm sm:p-12">
      <div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-xl bg-primary text-primary-foreground"><Clock3 aria-hidden="true"/></span><strong className="text-2xl font-bold tracking-tight">WF Ponto</strong></div>
      <h1 className="mt-10 text-3xl font-semibold tracking-tight">Gestão de ponto para empresas.</h1>
      <p className="mt-4 text-muted-foreground">Nosso site está em preparação. Se você já é cliente, acesse o endereço fornecido para sua empresa.</p>
      <a className="mt-8 inline-flex items-center gap-2 text-sm font-medium underline underline-offset-4" href="https://master.wfponto.com.br/">Acesso ao painel central <ArrowUpRight size={16} aria-hidden="true"/></a>
    </div>
  </main>;
}
