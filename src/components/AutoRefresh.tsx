"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Жаңы билдирүүлөрдү көрсөтүү үчүн бетти ар N секунд сайын жаңыртат. */
export default function AutoRefresh({ ms = 3000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), ms);
    return () => clearInterval(t);
  }, [router, ms]);
  return null;
}
