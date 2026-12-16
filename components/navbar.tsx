import { UserButton } from "@clerk/nextjs";
import MobileSidebar from "@/components/mobile-sidebar";
import ThemeToggle from "@/components/theme-toggle";

const Navbar = () => {
  return (
    <div className="flex items-center h-14 px-6 justify-between border-b border-neutral-200 dark:border-neutral-800 bg-background">
      <div className="md:hidden">
        <MobileSidebar />
      </div>
      <div className="flex w-full justify-end items-center gap-3">
        <ThemeToggle />
        <UserButton />
      </div>
    </div>
  );
};

export default Navbar;
