import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium cursor-pointer transition-[transform,background-color,border-color,color,box-shadow,filter] duration-150 ease-[var(--ease-out)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-[#0A84FF] text-[#F2E4C9] shadow-[0_4px_14px_rgba(10,132,255,0.4)] hover:bg-[#0070E0]",
        destructive:
          "border border-[#FF453A]/30 bg-[#FF453A]/15 text-[#FF453A] hover:bg-[#FF453A]/25",
        outline:
          "border border-[#E8D8B8]/20 bg-[#E8D8B8]/5 text-[#E8D8B8] hover:bg-[#E8D8B8]/12",
        secondary: "border border-[#E8D8B8]/15 bg-[#E8D8B8]/10 text-[#E8D8B8] hover:bg-[#E8D8B8]/15",
        ghost: "text-[#E8D8B8]/80 hover:bg-[#E8D8B8]/10 hover:text-[#E8D8B8]",
        link: "text-[#0A84FF] underline-offset-4 hover:underline",
        hero: "bg-[#0A84FF] text-[#F2E4C9] font-medium shadow-[0_4px_14px_rgba(10,132,255,0.4)] hover:bg-[#0070E0]",
        console:
          "border border-[#E8D8B8]/15 bg-[#E8D8B8]/10 text-[#E8D8B8]/90 hover:bg-[#E8D8B8]/15 hover:border-[#E8D8B8]/25",
      },
      size: {
        default: "h-9 px-5 py-2",
        sm: "h-8 rounded-full px-3.5 text-xs",
        lg: "h-10 rounded-full px-8",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
