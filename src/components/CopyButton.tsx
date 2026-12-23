import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  variant?: 'default' | 'subtle' | 'primary' | 'icon';
  ariaLabel?: string;
  className?: string;
}

export function CopyButton({
  text,
  label = 'Copiar',
  copiedLabel = 'Copiado',
  variant = 'default',
  ariaLabel,
  className = '',
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C2D4F] whitespace-nowrap shrink-0 cursor-pointer';

  const variants: Record<NonNullable<CopyButtonProps['variant']>, string> = {
    default:
      'px-3.5 py-2 text-xs rounded-lg border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 hover:border-zinc-400',
    subtle:
      'px-2.5 py-1.5 text-xs rounded-md text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950',
    primary:
      'px-4 py-2.5 text-sm rounded-lg bg-[#18181B] text-white hover:bg-zinc-800',
    icon: 'p-2 text-zinc-600 rounded-md hover:bg-zinc-100 hover:text-zinc-950',
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={ariaLabel || `${label} ${text}`}
      className={`${base} ${variants[variant]} ${className}`}
    >
      {copied ? (
        <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
      ) : (
        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
      )}
      {variant !== 'icon' && <span>{copied ? copiedLabel : label}</span>}
    </button>
  );
}
