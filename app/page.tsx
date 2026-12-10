import { redirect } from "next/navigation";

export default function Home() {
  // La app arranca en el punto de venta: es lo primero que se usa al abrir.
  redirect("/pos");
}
