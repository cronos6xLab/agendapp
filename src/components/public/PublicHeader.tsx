import { useState } from 'react';
import { Menu, X } from 'lucide-react';

export type PublicTab = 'agendar' | 'mis-reservas' | 'servicios' | 'planes';

interface PublicHeaderProps {
  brandName: string;
  activeTab: PublicTab;
  onSelectTab: (tab: PublicTab) => void;
  onOpenOwnerConsole: () => void;
  hasClientSession: boolean;
  isOwnerSignedIn: boolean;
}

export function PublicHeader({
  brandName,
  activeTab,
  onSelectTab,
  onOpenOwnerConsole,
  hasClientSession,
  isOwnerSignedIn,
}: PublicHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNav = (tab: PublicTab) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-zinc-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand wordmark (single line, no badges or subtitles) */}
        <button
          type="button"
          onClick={() => handleNav('agendar')}
          className="font-display text-xl font-semibold tracking-tight text-zinc-950 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#7C2D4F]"
        >
          {brandName}
        </button>

        {/* Zone 2: 4 clean single-line navigation links */}
        <nav
          aria-label="Navegación principal"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          <button
            type="button"
            onClick={() => handleNav('agendar')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'agendar'
                ? 'text-zinc-950 border-[#7C2D4F]'
                : 'text-zinc-600 border-transparent hover:text-zinc-950'
            }`}
          >
            Agendar cita
          </button>
          <button
            type="button"
            onClick={() => handleNav('mis-reservas')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'mis-reservas'
                ? 'text-zinc-950 border-[#7C2D4F]'
                : 'text-zinc-600 border-transparent hover:text-zinc-950'
            }`}
          >
            Mis reservas
          </button>
          <button
            type="button"
            onClick={() => handleNav('planes')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'planes'
                ? 'text-zinc-950 border-[#7C2D4F]'
                : 'text-zinc-600 border-transparent hover:text-zinc-950'
            }`}
          >
            Planes SaaS
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenOwnerConsole();
            }}
            className="py-1 text-zinc-600 border-b-2 border-transparent hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isOwnerSignedIn ? 'Mi Studio' : 'Panel Studio'}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action + mobile menu trigger */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'planes') {
                onOpenOwnerConsole();
              } else {
                handleNav(activeTab === 'mis-reservas' ? 'agendar' : 'mis-reservas');
              }
            }}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C2D4F]"
          >
            {activeTab === 'planes'
              ? isOwnerSignedIn
                ? 'Abrir mi Studio'
                : 'Probar 7 días gratis'
              : activeTab === 'mis-reservas'
                ? 'Nueva cita'
                : hasClientSession
                  ? 'Ver mis citas'
                  : 'Mis reservas'}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
            aria-expanded={mobileMenuOpen}
            className="md:hidden p-2.5 rounded-lg text-zinc-700 hover:bg-zinc-100 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && (
        <nav
          aria-label="Navegación móvil"
          className="md:hidden border-t border-zinc-200 bg-white px-4 py-3 flex flex-col gap-1"
        >
          <button
            type="button"
            onClick={() => handleNav('agendar')}
            className={`text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
              activeTab === 'agendar'
                ? 'bg-[#FDF2F6] text-[#7C2D4F]'
                : 'text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            Agendar cita
          </button>
          <button
            type="button"
            onClick={() => handleNav('mis-reservas')}
            className={`text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
              activeTab === 'mis-reservas'
                ? 'bg-[#FDF2F6] text-[#7C2D4F]'
                : 'text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            Mis reservas
          </button>
          <button
            type="button"
            onClick={() => handleNav('servicios')}
            className={`text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
              activeTab === 'servicios'
                ? 'bg-[#FDF2F6] text-[#7C2D4F]'
                : 'text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            Servicios
          </button>
          <button
            type="button"
            onClick={() => handleNav('planes')}
            className={`text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
              activeTab === 'planes'
                ? 'bg-[#FDF2F6] text-[#7C2D4F]'
                : 'text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            Planes SaaS
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenOwnerConsole();
            }}
            className="text-left px-3 py-2.5 rounded-lg text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            {isOwnerSignedIn ? 'Mi Studio' : 'Panel Studio'}
          </button>
        </nav>
      )}
    </header>
  );
}
