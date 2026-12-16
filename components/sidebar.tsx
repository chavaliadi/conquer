"use client";

import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { LayoutDashboard, Settings, History, LineChart, FileText } from "lucide-react";
import { usePathname } from "next/navigation";

const routes = [
  {
    label: "Dashboard",
    icon: LayoutDashboard,
    href: "/dashboard",
  },
  {
    label: "Resume",
    icon: FileText,
    href: "/resume",
  },
  {
    label: "History",
    icon: History,
    href: "/history",
  },
  {
    label: "Progress",
    icon: LineChart,
    href: "/progress",
  },
  {
    label: "Settings",
    icon: Settings,
    href: "/settings",
  },
];

const Sidebar = () => {
  const pathname = usePathname();

  return (
    <div className="py-4 flex flex-col h-full bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100">
      <div className="px-4 py-1 flex-1 space-y-6">
        <Link href="/dashboard" className="flex items-center gap-3 px-2 h-10">
          <div className="relative w-7 h-7 shrink-0">
            <Image
              fill
              sizes="28px"
              alt="Conquer"
              src="/logo-icon-dark.png"
              className="hidden dark:block object-contain"
            />
            <Image
              fill
              sizes="28px"
              alt="Conquer"
              src="/logo-icon-light.png"
              className="block dark:hidden object-contain"
            />
          </div>
          <span className="text-[17px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
            Conquer
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="space-y-1">
          {routes.map((route) => {
            const active = pathname === route.href;
            return (
              <Link
                href={route.href}
                key={route.href}
                className={cn(
                  "h-9 px-3 flex items-center gap-2.5 text-sm font-medium rounded-lg border-l-2 transition-colors",
                  active
                    ? "border-indigo-600 dark:border-indigo-400 bg-neutral-200/75 dark:bg-neutral-800/80 text-neutral-950 dark:text-neutral-50"
                    : "border-transparent text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-200/40 dark:hover:bg-neutral-900"
                )}
              >
                <route.icon
                  className={cn(
                    "w-4 h-4 shrink-0",
                    active
                      ? "text-indigo-600 dark:text-indigo-400"
                      : "text-neutral-500 dark:text-neutral-400"
                  )}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{route.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
};

export default Sidebar;
