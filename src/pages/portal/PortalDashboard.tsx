import React, { useEffect, useState } from 'react';
import { usePortal } from '@/contexts/PortalContext';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  FileText,
  Palmtree,
  Briefcase,
  User,
  Bell,
} from 'lucide-react';

export default function PortalDashboard() {
  const { employee, portalFetch } = usePortal();
  const [stats, setStats] = useState({ assinaturas: 0, documentos: 0, docsNaoLidos: 0, afastamentos: 0 });

  useEffect(() => {
    if (!employee) return;
    const loadStats = async () => {
      try {
        const [assinaturas, documentos, afastamentos] = await Promise.all([
          portalFetch<Array<{ closureId: string }>>('assinaturas', { employee_id: employee.id }),
          portalFetch<Array<{ recebimento_confirmado: boolean }>>('documentos', { employee_id: employee.id }),
          portalFetch<Array<{ id: string }>>('afastamentos', { employee_id: employee.id }),
        ]);
      setStats({
        assinaturas: assinaturas?.length || 0,
        documentos: documentos?.length || 0,
        docsNaoLidos: documentos?.filter((document) => !document.recebimento_confirmado)?.length || 0,
        afastamentos: afastamentos?.length || 0,
      });
      } catch {
        setStats({ assinaturas: 0, documentos: 0, docsNaoLidos: 0, afastamentos: 0 });
      }
    };
    void loadStats();
  }, [employee, portalFetch]);

  const cards = [
    {
      to: '/portal/dados',
      icon: User,
      label: 'Meus Dados',
      desc: 'Dados cadastrais',
      color: 'hsl(200,98%,39%)',
    },
    {
      to: '/portal/cartao-ponto',
      icon: CalendarDays,
      label: 'Cartão Ponto',
      desc: `${stats.assinaturas} meses fechados`,
      color: 'hsl(152,60%,40%)',
    },
    {
      to: '/portal/documentos',
      icon: FileText,
      label: 'Documentos',
      desc: `${stats.documentos} documentos`,
      badge: stats.docsNaoLidos > 0 ? `${stats.docsNaoLidos} novo(s)` : undefined,
      color: 'hsl(38,90%,50%)',
    },
    {
      to: '/portal/ferias',
      icon: Palmtree,
      label: 'Férias',
      desc: 'Período aquisitivo',
      color: 'hsl(280,60%,50%)',
    },
    {
      to: '/portal/afastamentos',
      icon: Briefcase,
      label: 'Afastamentos',
      desc: `${stats.afastamentos} registros`,
      color: 'hsl(0,72%,50%)',
    },
  ];

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Greeting */}
      <div>
        <h1 className="text-2xl font-bold">
          Olá, {employee?.nome?.split(' ')[0]}!
        </h1>
        <p className="text-[hsl(215,20%,55%)] mt-1 text-sm">
          Bem-vindo ao seu portal. Aqui você pode consultar seus dados e documentos.
        </p>
      </div>

      {/* Notification banner */}
      {stats.docsNaoLidos > 0 && (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-[hsl(38,90%,50%,0.12)] border border-[hsl(38,90%,50%,0.25)]">
          <Bell className="w-5 h-5 text-[hsl(38,90%,60%)]" />
          <p className="text-sm text-[hsl(38,90%,70%)]">
            Você tem <strong>{stats.docsNaoLidos}</strong> documento(s) pendente(s) de confirmação de recebimento.
          </p>
        </div>
      )}

      {/* Quick access cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => (
          <Link
            key={card.to}
            to={card.to}
            className="group relative bg-[hsl(220,25%,15%)] border border-[hsl(215,20%,22%)] rounded-2xl p-5 hover:border-[hsl(215,20%,30%)] transition-all hover:shadow-lg hover:shadow-black/20"
          >
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center mb-3"
              style={{ backgroundColor: `${card.color}20` }}
            >
              <card.icon className="w-5 h-5" style={{ color: card.color }} />
            </div>
            <h3 className="font-semibold text-sm">{card.label}</h3>
            <p className="text-xs text-[hsl(215,20%,50%)] mt-0.5">{card.desc}</p>
            {card.badge && (
              <span className="absolute top-4 right-4 bg-[hsl(38,90%,50%)] text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                {card.badge}
              </span>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
