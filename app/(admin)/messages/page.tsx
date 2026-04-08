import { getContactMessages } from "@/app/actions/messages";
import MessagesClient from "./MessagesClient";

export const dynamic = "force-dynamic";

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string; search?: string }>;
}) {
  const params = await searchParams;
  const page = Number(params.page) || 1;
  const filters = {
    status: params.status || "all",
    search: params.search || "",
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
