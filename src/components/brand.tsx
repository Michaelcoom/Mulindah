export function Brand({ className = "h-8" }: { className?: string }) {
  return (
    <>
      <img src="/logo-black.png" alt="Mulindah" width={240} height={159} className={`${className} w-auto dark:hidden`} />
      <img src="/logo-white.png" alt="Mulindah" width={240} height={159} className={`${className} hidden w-auto dark:block`} />
    </>
  );
}
