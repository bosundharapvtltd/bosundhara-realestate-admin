import {
  getAllProperties,
  getPropertyLocationFilterOptions,
} from "@/app/actions/properties";
import PropertiesClient from "./PropertiesClient";

export const dynamic = "force-dynamic";

export default async function PropertiesPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    status?: string;
    type?: string;
    location?: string;
    search?: string;
    date?: string;
  }>;
}) {
  const params = await searchParams;
  const page = Number(params.page) || 1;
  const filters = {
    status: params.status || "all",
    property_type: params.type || "all",
    location: params.location || "all",
    search: params.search || "",
    date: params.date || "",
  };

  const locationOptions = await getPropertyLocationFilterOptions({
    status: filters.status,
    property_type: filters.property_type,
  });

  const hasLocationOption =
    filters.location === "all" ||
    locationOptions.some(
      (option) => option.trim().toLowerCase() === filters.location.trim().toLowerCase()
    );

  const safeFilters = hasLocationOption
    ? filters
    : {
        ...filters,
        location: "all",
      };

  const result = await getAllProperties(page, 10, safeFilters);

  return (
    <PropertiesClient
      properties={result.data}
      total={result.total}
      page={result.page}
      totalPages={result.total_pages}
      filters={safeFilters}
      locationOptions={locationOptions}
    />
  );
}
