"use client";
import React, { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { useData } from "@/lib/store";
import { Badge, Button, Card, Empty, Input, PageHeader, Select, Table, Td, Th } from "@/components/ui";
import { exportExcel } from "@/lib/excel";
import { fmtDateTime, todayISO } from "@/lib/utils";

const TYPE_LABEL: Record<string, string> = {
  expenses: "Expense",
  payments: "Payment",
  vendors: "Vendor",
  documents: "Document",
  paymentAccounts: "Account",
  entities: "Entity",
  users: "User",
  settings: "Settings",
  workspace: "Workspace",
};

export default function ActivityPage() {
  const { activity, users, maps, entityFilter } = useData();
  const [q, setQ] = useState("");
  const [user, setUser] = useState("");
  const [type, setType] = useState("");
  const [from, setFrom] = useState("");
  const rows = useMemo(
    () =>
      activity.filter(
        (a) =>
          (entityFilter === "all" || !a.entityId || a.entityId === entityFilter) &&
          (!user || a.uid === user) &&
          (!type || a.targetType === type) &&
          (!from || a.at >= from) &&
          (!q || `${a.summary} ${a.userName} ${a.action}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [activity, entityFilter, user, type, from, q],
  );
  return (
    <div>
      <PageHeader
        title="Activity Log"
        description="Every change is recorded and can't be edited or deleted. Showing the latest 1,000 entries."
        actions={
          <Button
            variant="outline"
            onClick={() =>
              exportExcel(`RECC activity ${todayISO()}`, [
                { name: "Activity", rows: rows.map((a) => ({ When: fmtDateTime(a.at), User: a.userName, Action: a.action, Area: TYPE_LABEL[a.targetType] || a.targetType, Entity: a.entityId ? maps.entity.get(a.entityId)?.shortCode : "", Details: a.summary })) },
              ])
            }
          >
            <Download className="h-4 w-4" /> Export
          </Button>
        }
      />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <Input placeholder="Search activity…" value={q} onChange={(e) => setQ(e.target.value)} className="w-64" />
          <Select className="w-44" value={user} onChange={(e) => setUser(e.target.value)} placeholder="All users" options={users.map((u) => ({ value: u.id, label: u.name }))} />
          <Select className="w-40" value={type} onChange={(e) => setType(e.target.value)} placeholder="All areas" options={Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }))} />
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" title="From date" />
        </div>
        {rows.length === 0 ? (
          <Empty title="No activity" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>User</Th>
                <Th>Action</Th>
                <Th>Area</Th>
                <Th>Entity</Th>
                <Th>Details</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <Td className="whitespace-nowrap text-xs text-slate-500">{fmtDateTime(a.at)}</Td>
                  <Td className="whitespace-nowrap text-xs font-medium">{a.userName}</Td>
                  <Td>
                    <Badge tone={a.action === "deleted" || a.action === "cancelled" ? "red" : a.action === "created" ? "green" : "grey"}>{a.action}</Badge>
                  </Td>
                  <Td className="text-xs">{TYPE_LABEL[a.targetType] || a.targetType}</Td>
                  <Td className="text-xs">{a.entityId ? maps.entity.get(a.entityId)?.shortCode : ""}</Td>
                  <Td className="text-sm text-slate-700">{a.summary}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
