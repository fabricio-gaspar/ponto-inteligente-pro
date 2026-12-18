import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TerminalRouteGate } from '@/components/auth/TerminalRouteGate';
const state=vi.hoisted(()=>({terminal:true}));
vi.mock('@/services/terminalMode',()=>({isTerminalMode:()=>state.terminal}));
afterEach(()=>{cleanup();state.terminal=true;});
it('impede navegação para o painel no aparelho vinculado',()=>{
  render(<MemoryRouter initialEntries={['/master']}><TerminalRouteGate><Routes><Route path="/master" element={<p>Painel Master</p>}/><Route path="/terminal" element={<p>Quiosque dedicado</p>}/></Routes></TerminalRouteGate></MemoryRouter>);
  expect(screen.getByText('Quiosque dedicado')).toBeInTheDocument();expect(screen.queryByText('Painel Master')).not.toBeInTheDocument();
});
it('permite o endereço de quiosque por empresa sem liberar o painel',()=>{
  render(<MemoryRouter initialEntries={['/quiosque/empresa-a']}><TerminalRouteGate><Routes><Route path="/quiosque/:slug" element={<p>Quiosque da empresa</p>}/><Route path="/terminal" element={<p>Quiosque legado</p>}/></Routes></TerminalRouteGate></MemoryRouter>);
  expect(screen.getByText('Quiosque da empresa')).toBeInTheDocument();
});
it('mantém a navegação normal em computadores sem terminal vinculado',()=>{
  state.terminal=false;render(<MemoryRouter initialEntries={['/master']}><TerminalRouteGate><Routes><Route path="/master" element={<p>Painel Master</p>}/><Route path="/terminal" element={<p>Quiosque dedicado</p>}/></Routes></TerminalRouteGate></MemoryRouter>);
  expect(screen.getByText('Painel Master')).toBeInTheDocument();
});
