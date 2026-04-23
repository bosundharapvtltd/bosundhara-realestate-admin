"use client";

type BlockProps = {
  className?: string;
};

type CardProps = {
  children: React.ReactNode;
  className?: string;
};

function Block({ className = "" }: BlockProps) {
  return <div aria-hidden="true" className={`skeleton ${className}`.trim()} />;
}

function Line({ className = "" }: BlockProps) {
  return <Block className={`h-4 rounded-full ${className}`.trim()} />;
}

function Circle({ className = "" }: BlockProps) {
  return <Block className={`rounded-full ${className}`.trim()} />;
}

function Card({ children, className = "" }: CardProps) {
  return <div className={`admin-card ${className}`.trim()}>{children}</div>;
}

function TableHeader({ columns }: { columns: string[] }) {
  return (
    <thead>
      <tr>
        {columns.map((column) => (
          <th key={column}>{column}</th>
        ))}
      </tr>
    </thead>
  );
}

function GenericTableRows({
  rows,
  columns,
  withImage = false,
}: {
  rows: number;
  columns: number;
  withImage?: boolean;
}) {
  return (
    <tbody>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <tr key={`row-${rowIndex}`}>
          {Array.from({ length: columns }).map((__, columnIndex) => (
            <td key={`cell-${rowIndex}-${columnIndex}`}>
              {columnIndex === 0 && withImage ? (
                <div className="flex items-center gap-3">
                  <Block className="h-10 w-14 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Line className="w-40" />
                    <Line className="w-28 h-3" />
                  </div>
                </div>
              ) : columnIndex === columns - 1 ? (
                <div className="flex justify-end">
                  <Block className="h-8 w-8 rounded-lg" />
                </div>
              ) : (
                <Line
                  className={
                    columnIndex % 2 === 0 ? "w-20" : "w-28"
                  }
                />
              )}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}

function PaginationSkeleton() {
  return (
    <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100">
      <Line className="w-36 h-3" />
      <div className="flex items-center gap-2">
        <Block className="h-8 w-8 rounded-lg" />
        <Block className="h-8 w-10 rounded-lg" />
        <Block className="h-8 w-8 rounded-lg" />
      </div>
    </div>
  );
}

function FiltersSkeleton({ count }: { count: number }) {
  return (
    <Card className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Block className="h-11 flex-1 rounded-lg" />
        {Array.from({ length: count }).map((_, index) => (
          <Block
            key={`filter-${index}`}
            className="h-11 rounded-lg sm:w-[150px]"
          />
        ))}
      </div>
    </Card>
  );
}

export function AdminShellLoading({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-admin-bg">
      <aside className="hidden lg:flex w-64 flex-col bg-slate-900 text-white">
        <div className="border-b border-white/10 px-4 py-4">
          <div className="flex items-center gap-3">
            <Block className="h-9 w-9 rounded-lg bg-white/15" />
            <div className="space-y-2">
              <Block className="h-4 w-24 rounded-full bg-white/15" />
              <Block className="h-3 w-20 rounded-full bg-white/10" />
            </div>
          </div>
        </div>

        <div className="flex-1 space-y-2 px-3 py-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <Block
              key={`nav-${index}`}
              className="h-10 rounded-lg bg-white/10"
            />
          ))}
        </div>

        <div className="border-t border-white/10 px-3 py-4">
          <Block className="h-10 rounded-lg bg-white/10" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-200/60 bg-white/80 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Block className="h-9 w-9 rounded-xl lg:hidden" />
              <div className="space-y-2">
                <Line className="w-24 h-3" />
                <Line className="w-32" />
              </div>
            </div>
            <Block className="h-9 w-9 rounded-lg" />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="mb-4 flex justify-end">
            <Block className="h-10 w-28 rounded-lg" />
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}

export function DashboardPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Line className="h-8 w-40" />
        <Line className="w-64" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <Card key={`stat-${index}`} className="p-5">
            <div className="flex items-center gap-4">
              <Circle className="h-11 w-11" />
              <div className="space-y-2">
                <Line className="w-24 h-3" />
                <Line className="w-14 h-7 rounded-lg" />
              </div>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <Line className="w-36" />
            <Line className="w-16 h-3" />
          </div>
          <div className="overflow-hidden">
            <div className="grid grid-cols-[1.7fr_0.7fr_0.6fr] gap-0 bg-slate-900/95 px-5 py-3">
              <Block className="h-4 rounded-full bg-white/15" />
              <Block className="h-4 rounded-full bg-white/15" />
              <Block className="h-4 rounded-full bg-white/15" />
            </div>
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={`property-${index}`}
                className="grid grid-cols-[1.7fr_0.7fr_0.6fr] gap-4 border-b border-slate-100 px-5 py-4"
              >
                <div className="flex items-start gap-4">
                  <Block className="h-20 w-28 rounded-md" />
                  <div className="flex-1 space-y-2 pt-1">
                    <Line className="w-40" />
                    <Line className="w-28 h-3" />
                    <Line className="w-24 h-3" />
                    <Line className="w-20" />
                  </div>
                </div>
                <div className="pt-2">
                  <Block className="h-6 w-24 rounded-full" />
                </div>
                <div className="space-y-2 pt-1">
                  <Line className="w-16 h-3" />
                  <Line className="w-16 h-3" />
                  <Line className="w-16 h-3" />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <div className="space-y-6">
          {Array.from({ length: 2 }).map((_, index) => (
            <Card key={`side-${index}`} className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <Line className="w-32" />
                <Line className="w-16 h-3" />
              </div>
              <div className="divide-y divide-slate-100">
                {Array.from({ length: 4 }).map((__, itemIndex) => (
                  <div
                    key={`side-item-${index}-${itemIndex}`}
                    className="flex items-start gap-3 px-5 py-4"
                  >
                    <Circle className="h-9 w-9" />
                    <div className="flex-1 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Line className="w-24" />
                        <Line className="w-12 h-3" />
                      </div>
                      <Line className="w-full h-3" />
                      <Block className="h-5 w-20 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </div>

      <Card>
        <div className="border-b border-slate-100 px-5 py-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <Line className="w-28" />
              <Line className="w-40 h-3" />
            </div>
            <Block className="h-6 w-20 rounded-full" />
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <Block
                  key={`tab-${index}`}
                  className="h-8 w-16 rounded-md"
                />
              ))}
            </div>
            <div className="flex gap-2">
              <Block className="h-9 w-36 rounded-lg" />
              <Block className="h-9 w-36 rounded-lg" />
            </div>
          </div>
        </div>

        <div className="p-5">
          <Block className="h-56 rounded-2xl" />
        </div>
      </Card>
    </div>
  );
}

export function PropertiesPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Line className="h-8 w-36" />
          <Line className="w-60" />
        </div>
        <Block className="h-11 w-36 rounded-lg" />
      </div>

      <FiltersSkeleton count={4} />

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="w-full pb-4">
          <table className="w-full admin-table">
            <TableHeader
              columns={[
                "Property",
                "Location",
                "Price",
                "Type",
                "Status",
                "Date",
                "Actions",
              ]}
            />
            <GenericTableRows rows={6} columns={7} withImage />
          </table>
        </div>
        <PaginationSkeleton />
      </div>
    </div>
  );
}

export function MyPropertiesPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Line className="h-8 w-40" />
          <Line className="w-60" />
        </div>
        <Block className="h-11 w-40 rounded-xl" />
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Card key={`summary-${index}`} className="p-4">
            <Line className="w-16 h-3" />
            <Line className="mt-3 h-8 w-14 rounded-lg" />
          </Card>
        ))}
      </div>

      <Card className="p-5">
        <div className="mb-6 flex flex-col gap-4 md:flex-row">
          <Block className="h-11 flex-1 rounded-xl" />
          <Block className="h-11 rounded-xl md:w-48" />
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="w-full pb-4">
            <table className="w-full admin-table">
              <TableHeader
                columns={[
                  "Property",
                  "Location",
                  "Price",
                  "Type",
                  "Status",
                  "Date",
                  "Actions",
                ]}
              />
              <GenericTableRows rows={5} columns={7} withImage />
            </table>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function MessagesPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Line className="h-8 w-48" />
        <Line className="w-72" />
      </div>

      <FiltersSkeleton count={2} />

      <Card className="overflow-hidden">
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={`message-${index}`}
              className="flex items-start gap-4 px-5 py-4"
            >
              <Circle className="h-10 w-10" />
              <div className="flex-1 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Line className="w-24" />
                    <Block className="h-5 w-16 rounded-full" />
                  </div>
                  <Line className="w-14 h-3" />
                </div>
                <Line className="w-56" />
                <Line className="w-full h-3" />
                <div className="flex gap-3">
                  <Line className="w-32 h-3" />
                  <Line className="w-28 h-3" />
                </div>
              </div>
              <Block className="h-8 w-8 rounded-lg" />
            </div>
          ))}
        </div>
        <PaginationSkeleton />
      </Card>
    </div>
  );
}

export function ReviewsPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Line className="h-8 w-24" />
        <Line className="w-56" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Card key={`review-stat-${index}`} className="p-5">
            <div className="flex items-center gap-3">
              <Circle className="h-12 w-12" />
              <div className="flex-1 space-y-2">
                <Line className="w-24 h-3" />
                <Line className="w-20 h-7 rounded-lg" />
              </div>
            </div>
          </Card>
        ))}
      </div>

      <FiltersSkeleton count={2} />

      <Card className="overflow-hidden">
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={`review-${index}`}
              className="flex items-start gap-4 px-5 py-4"
            >
              <Circle className="h-10 w-10" />
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <Line className="w-28" />
                  <Line className="w-20 h-3" />
                  <Line className="w-14 h-3" />
                </div>
                <div className="flex items-center gap-2">
                  <Block className="h-6 w-6 rounded" />
                  <Line className="w-32 h-3" />
                </div>
                <Line className="w-full h-3" />
                <Line className="w-4/5 h-3" />
              </div>
              <Block className="h-9 w-9 rounded-lg" />
            </div>
          ))}
        </div>
        <PaginationSkeleton />
      </Card>
    </div>
  );
}

export function PropertyDetailPageSkeleton() {
  return (
    <div className="space-y-0 -mx-6 -mt-6">
      <div className="sticky top-0 z-30 flex flex-col gap-3 border-b border-slate-100 bg-white px-6 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <Line className="w-36" />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 5 }).map((_, index) => (
            <Block
              key={`action-${index}`}
              className="h-9 w-24 rounded-lg"
            />
          ))}
        </div>
      </div>

      <Block className="h-[50vh] w-full rounded-none sm:h-[60vh]" />

      <div className="flex items-center justify-center gap-2 bg-white py-4">
        {Array.from({ length: 5 }).map((_, index) => (
          <Circle key={`dot-${index}`} className="h-2 w-2" />
        ))}
      </div>

      <div className="bg-[#F8FAFC] px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 lg:flex-row lg:items-start">
          <div className="flex-1 space-y-6">
            {Array.from({ length: 5 }).map((_, index) => (
              <Card key={`main-card-${index}`} className="p-6">
                <div className="space-y-4">
                  <Line className="h-7 w-48" />
                  <Line className="w-full" />
                  <Line className="w-4/5" />
                  {index === 0 && (
                    <div className="grid grid-cols-3 gap-3 pt-4">
                      {Array.from({ length: 3 }).map((__, statIndex) => (
                        <div
                          key={`quick-stat-${statIndex}`}
                          className="space-y-2 border-t border-slate-100 pt-4"
                        >
                          <Line className="w-16 h-3" />
                          <Line className="w-12 h-6 rounded-lg" />
                        </div>
                      ))}
                    </div>
                  )}
                  {index === 3 && <Block className="h-72 rounded-xl" />}
                </div>
              </Card>
            ))}
          </div>

          <div className="w-full space-y-6 lg:w-[320px]">
            {Array.from({ length: 4 }).map((_, index) => (
              <Card key={`sidebar-card-${index}`} className="p-6">
                <div className="space-y-4">
                  <Line className="w-32" />
                  <div className="flex items-center gap-3">
                    <Circle className="h-12 w-12" />
                    <div className="space-y-2">
                      <Line className="w-28" />
                      <Line className="w-20 h-3" />
                    </div>
                  </div>
                  <Line className="w-full h-3" />
                  <Line className="w-5/6 h-3" />
                </div>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PostPropertyPageSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-24 pt-16 font-sans sm:pt-20">
      <Block className="h-[50vh] w-full rounded-none bg-[#dbeafe] sm:h-[55vh] lg:h-[60vh]" />

      <div className="mx-auto mt-8 flex max-w-[1000px] flex-col gap-6 px-4 sm:gap-8 sm:px-6 lg:px-8">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={`form-section-${index}`}
            className="rounded-2xl border border-[#F3F4F6] bg-white p-6 shadow-sm sm:p-8"
          >
            <Block className="mb-6 h-5 w-40 rounded bg-[#e2e8f0]" />
            <div className="space-y-5">
              <Block className="h-12 rounded-full bg-[#eef2f7]" />
              <Block className="h-12 rounded-full bg-[#eef2f7]" />
              <Block className="h-28 rounded-2xl bg-[#eef2f7]" />
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <Block className="h-12 rounded-full bg-[#eef2f7]" />
                <Block className="h-12 rounded-full bg-[#eef2f7]" />
              </div>
            </div>
          </div>
        ))}

        <div className="mx-auto w-full max-w-[460px] rounded-2xl border border-[#E5E7EB] bg-white p-3 sm:p-4">
          <Block className="h-12 rounded-full" />
        </div>
      </div>
    </div>
  );
}

export function PostPropertyPreviewSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-16 pt-16 font-sans sm:pt-20">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Line className="w-28" />
          <Block className="h-10 w-24 rounded-full" />
        </div>

        <Block className="h-[44vh] rounded-[28px]" />

        <div className="mt-8 flex flex-col gap-6 lg:flex-row lg:items-start">
          <div className="flex-1 space-y-6">
            {Array.from({ length: 5 }).map((_, index) => (
              <Card key={`preview-main-${index}`} className="p-6">
                <Line className="h-7 w-44" />
                <div className="mt-4 space-y-3">
                  <Line className="w-full" />
                  <Line className="w-5/6" />
                  {index === 2 && <Block className="h-72 rounded-xl" />}
                </div>
              </Card>
            ))}
          </div>

          <div className="w-full space-y-6 lg:w-[320px] xl:w-[380px]">
            {Array.from({ length: 3 }).map((_, index) => (
              <Card key={`preview-side-${index}`} className="p-6">
                <div className="space-y-4">
                  <Line className="w-36" />
                  <Block className="h-12 rounded-xl" />
                  <Block className="h-12 rounded-xl" />
                  <Block className="h-12 rounded-xl" />
                </div>
              </Card>
            ))}
          </div>
        </div>

        <div className="mx-auto mt-8 w-full max-w-[460px] rounded-2xl border border-[#E5E7EB] bg-white p-3 sm:p-4">
          <Block className="h-12 rounded-full" />
        </div>
      </div>
    </div>
  );
}

export function AdminAppLoadingSkeleton() {
  return (
    <AdminShellLoading>
      <DashboardPageSkeleton />
    </AdminShellLoading>
  );
}
