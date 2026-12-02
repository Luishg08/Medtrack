import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[0.7rem] font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default: "border-[#30D158]/30 bg-[#30D158]/15 text-[#30D158]",
        secondary: "border-[#E8D8B8]/15 bg-[#E8D8B8]/10 text-[#E8D8B8]",
        destructive: "border-[#FF453A]/30 bg-[#FF453A]/15 text-[#FF453A]",
        outline: "border-[#E8D8B8]/20 bg-black/25 text-[#E8D8B8]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> { }

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
