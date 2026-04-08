import { getPropertyById } from "@/app/actions/properties";
import { notFound } from "next/navigation";
import PropertyDetailClient from "./PropertyDetailClient";

export const dynamic = "force-dynamic";

export default async function PropertyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const routeParams = await params;
  const property = await getPropertyById(routeParams.id);

  if (!property) {
    notFound();
  }

  return <PropertyDetailClient property={property} />;
}
