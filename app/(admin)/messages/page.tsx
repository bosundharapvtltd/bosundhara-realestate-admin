import { getContactMessages } from "@/app/actions/messages";
import MessagesClient from "./MessagesClient";

export const dynamic = "force-dynamic";

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: { page?: string; status?: string; search?: string };
}) {
  const page = Number(searchParams.page) || 1;
  const filters = {
    status: searchParams.status || "all",
    search: searchParams.search || "",
  };

  const result = await getContactMessages(page, 10, filters);

  return (
    <MessagesClient
      messages={result.data}
      total={result.total}
      page={result.page}
      totalPages={result.total_pages}
      filters={filters}
    />
  );
}
