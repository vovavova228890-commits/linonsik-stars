import * as React from "react"
import { Select as BaseSelect } from "@radix-ui/react-select"
// Using standard select for simpler layout or just Radix if we build it out fully.
// To save time and file bulk, I'll use standard HTML select styled as a component, since Radix select is large.
// Wait, they want a dense trading terminal feel. A styled HTML select works perfectly for this and has native bindings.

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...props }, ref) => {
  return (
    <select
      ref={ref}
      className={cn(
        "flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
})
Select.displayName = "Select"

import { cn } from "@/lib/utils"
