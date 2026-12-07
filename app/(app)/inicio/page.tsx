import { redirect } from "next/navigation";
import { DashboardModule } from "@/components/modules/dashboard";
import { SHOW_INICIO_UI } from "@/lib/feature-visibility";

export default function Page() {
  // Inicio está oculto (ver SHOW_INICIO_UI); la dirección lleva al Punto de venta.
  if (!SHOW_INICIO_UI) redirect("/pos");
  return <DashboardModule />;
}
