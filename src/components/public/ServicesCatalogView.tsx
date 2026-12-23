import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ConfigSistema, Servicio } from '../../types';
import { formatCurrency } from '../../utils/calendar';

interface ServicesCatalogViewProps {
  servicios: Servicio[];
  config: Omit<ConfigSistema, 'admin_pin'>;
  onSelectServiceToBook: (serviceId: string) => void;
}

export function ServicesCatalogView({
  servicios,
  config,
  onSelectServiceToBook,
}: ServicesCatalogViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');

  const categories = useMemo(() => {
    const unique = Array.from(new Set(servicios.map((s) => s.categoria)));
    return ['Todos', ...unique];
  }, [servicios]);

  const filtered = useMemo(() => {
    if (selectedCategory === 'Todos') return servicios;
    return servicios.filter((s) => s.categoria === selectedCategory);
  }, [servicios, selectedCategory]);

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-zinc-950">
            Menú de servicios
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600">
            Tratamientos diseñados a medida en {config.nombre_negocio}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-100 rounded-lg self-start">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((srv) => (
          <article
            key={srv.id}
            className="bg-white border border-zinc-200 rounded-xl p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>{srv.categoria}</span>
                <span className="tabular-nums">{srv.duracion_min} min</span>
              </div>
              <h2 className="mt-2 font-display text-lg font-semibold text-zinc-950">
                {srv.nombre}
              </h2>
              <p className="mt-2 text-sm text-zinc-600 leading-relaxed">{srv.descripcion}</p>
            </div>

            <div className="mt-6 pt-4 border-t border-zinc-100 flex items-center justify-between">
              <span className="font-mono text-base font-semibold text-zinc-950 tabular-nums">
                {formatCurrency(srv.precio, config.moneda)}
              </span>
              <button
                type="button"
                onClick={() => onSelectServiceToBook(srv.id)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#7C2D4F] hover:text-[#64223F] cursor-pointer"
              >
                <span>Agendar</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
