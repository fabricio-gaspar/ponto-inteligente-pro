import React from 'react';
import { AppLayout } from '@/components/layout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { HelpCircle, BookOpen, MessageCircle, Video } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

const faqs = [
  {
    pergunta: 'Como registrar ponto pelo quiosque?',
    resposta:
      'Acesse o Modo Quiosque, digite sua matrícula ou CPF, posicione-se na frente da câmera e aguarde a confirmação do registro.',
  },
  {
    pergunta: 'O que fazer se esqueci de bater o ponto?',
    resposta:
      'Solicite ao RH o lançamento de uma justificativa ou abono. Acesse Movimentações > Justificativas para acompanhar.',
  },
  {
    pergunta: 'Como funciona o cálculo de horas extras?',
    resposta:
      'As horas extras são calculadas automaticamente com base no horário contratual. Extras em dias úteis vão para 50%, sábados 70%, domingos e feriados 100%.',
  },
  {
    pergunta: 'Posso bater ponto sem internet?',
    resposta:
      'Sim! O sistema funciona offline. As marcações são salvas localmente e sincronizadas quando a conexão for restabelecida.',
  },
  {
    pergunta: 'O que é o hash de integridade?',
    resposta:
      'É um código único usado na trilha de integridade de cada marcação. A conformidade regulatória completa depende da implantação, documentação e auditoria do ambiente.',
  },
];

export default function Ajuda() {
  const { toast } = useToast();

  const handleScrollToFaq = () => {
    document.getElementById('faq-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleTutoriais = () => {
    toast({
      title: 'Em breve',
      description: 'Tutoriais em vídeo estarão disponíveis em breve.',
    });
  };

  const handleSuporte = () => {
    window.open('mailto:suporte@pontowebpro.com.br?subject=Suporte PontoWeb Pro', '_blank');
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Central de Ajuda</h1>
          <p className="text-muted-foreground">
            Tire suas dúvidas sobre o PontoWeb Pro
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <Card className="cursor-pointer hover:border-primary transition-colors" onClick={handleScrollToFaq}>
            <CardContent className="pt-6">
              <div className="flex flex-col items-center text-center">
                <BookOpen className="w-10 h-10 text-primary mb-3" />
                <h3 className="font-medium">Documentação</h3>
                <p className="text-sm text-muted-foreground">
                  Manual completo do sistema
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="cursor-pointer hover:border-primary transition-colors" onClick={handleTutoriais}>
            <CardContent className="pt-6">
              <div className="flex flex-col items-center text-center">
                <Video className="w-10 h-10 text-primary mb-3" />
                <h3 className="font-medium">Tutoriais em Vídeo</h3>
                <p className="text-sm text-muted-foreground">
                  Aprenda na prática
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="cursor-pointer hover:border-primary transition-colors" onClick={handleSuporte}>
            <CardContent className="pt-6">
              <div className="flex flex-col items-center text-center">
                <MessageCircle className="w-10 h-10 text-primary mb-3" />
                <h3 className="font-medium">Suporte</h3>
                <p className="text-sm text-muted-foreground">
                  Fale com nossa equipe
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card id="faq-section">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5" />
              Perguntas Frequentes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Accordion type="single" collapsible className="w-full">
              {faqs.map((faq, index) => (
                <AccordionItem key={index} value={`item-${index}`}>
                  <AccordionTrigger className="text-left">
                    {faq.pergunta}
                  </AccordionTrigger>
                  <AccordionContent className="text-muted-foreground">
                    {faq.resposta}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
