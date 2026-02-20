import { toast as sonnerToast } from "sonner";

// Compatibility layer: redirects all toast() calls to Sonner
// so we can remove the Radix Toaster component (which caused
// duplicate-React-instance crashes).

type ToastProps = {
  title?: string;
  description?: string;
  variant?: "default" | "destructive";
  action?: React.ReactNode;
  [key: string]: any;
};

function toast({ title, description, variant, ...rest }: ToastProps) {
  if (variant === "destructive") {
    sonnerToast.error(title, { description });
  } else {
    sonnerToast(title, { description });
  }
}

function useToast() {
  return {
    toast,
    dismiss: (toastId?: string) => sonnerToast.dismiss(toastId as any),
    toasts: [] as any[],
  };
}

export { useToast, toast };
