import { JSX } from "@solidjs/web";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
  onClick?: (e: MouseEvent) => void;
  ariaLabel?: string;
  children?: JSX.Element;
  class?: string;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary: "bg-[var(--color-accent)] text-white hover:bg-[var(--color-accent-hover)]",
  secondary: "bg-[var(--color-surface-elevated)] text-[var(--color-text)] border border-[var(--color-border)] hover:bg-[var(--color-surface)]",
  ghost: "bg-transparent text-[var(--color-text)] hover:bg-[var(--color-surface-elevated)]",
  danger: "bg-[var(--color-danger)] text-white hover:opacity-90",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "min-h-[44px] px-3 py-2 text-sm",
  md: "min-h-[44px] px-4 py-2.5 text-base",
  lg: "min-h-[48px] px-6 py-3 text-lg",
};

export default function Button(props: ButtonProps) {
  const variant = () => props.variant ?? "primary";
  const size = () => props.size ?? "md";
  const disabled = () => Boolean(props.disabled || props.loading);

  return (
    <button
      type={props.type ?? "button"}
      disabled={disabled()}
      aria-busy={props.loading ? "true" : undefined}
      aria-disabled={disabled() ? "true" : undefined}
      aria-label={props.ariaLabel}
      onClick={props.onClick}
      class={`inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] disabled:opacity-50 disabled:cursor-not-allowed ${variantClasses[variant()]} ${sizeClasses[size()]} ${props.class ?? ""}`}
    >
      {props.loading && (
        <span
          class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      )}
      {props.children}
    </button>
  );
}