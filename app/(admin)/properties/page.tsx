import { getAllProperties } from "@/app/actions/properties";
import PropertiesClient from "./PropertiesClient";

export const dynamic = "force-dynamic";

export default async function PropertiesPage({
  searchParams,
}: {
  searchParams: { page?: string; status?: string; type?: string; search?: string; date?: string };
}) {
  const page = Number(searchParams.page) || 1;
  const filters = {
    status: searchParams.status || "all",
    property_type: searchParams.type || "all",
    search: searchParams.search || "",
    date: searchParams.date || "",
  };

  const result = await getAllProperties(page, 10, filters);

  return (
    <PropertiesClient
      properties={result.data}
      total={result.total}
      page={result.page}
      totalPages={result.total_pages}
      filters={filters}
    />
  );
}
