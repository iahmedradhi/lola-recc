"use client";
import React, { useEffect, useState } from "react";
import { doc, setDoc, deleteDoc } from "firebase/firestore";
import { MailPlus, Pencil, Trash2 } from "lucide-react";
import { useAuth, useData } from "@/lib/store";
import { Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, PageHeader, Select, Table, Td, Th } from "@/components/ui";
import { useFeedback } from "@/components/feedback";
import { fb } from "@/lib/firebase";
import { getActor, logActivity, updateRecord } from "@/lib/actions";
import { ROLES } from "@/lib/constants";
import { basePath, fmtDateTime, label, nowISO } from "@/lib/utils";
import type { AppUser, Role } from "@/lib/types";

function EntityChecks({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { entities } = useData();
  return (
    <div className="space-y-1.5 rounded-lg border border-slate-200 p-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={value.length === 0} onChange={(e) => onChange(e.target.checked ? [] : entities.map((x) => x.id))} /> All entities
      </label>
      {entities.map((en) => (
        <label key={en.id} className="ml-5 flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            disabled={value.length === 0}
            checked={value.length === 0 || value.includes(en.id)}
            onChange={(e) => onChange(e.target.checked ? [...value, en.id] : value.filter((x) => x !== en.id))}
          />
          {en.name}
        </label>
      ))}
    </div>
  );
}

function InviteModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { run } = useFeedback();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("accountant");
  const [entityIds, setEntityIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setEmail("");
      setName("");
      setRole("accountant");
      setEntityIds([]);
    }
  }, [open]);
  const save = async () => {
    const id = email.trim().toLowerCase();
    setBusy(true);
    const ok = await run(async () => {
      await setDoc(doc(fb().db, "invites", id), { email: id, name: name.trim() || id, role, entityIds, invitedBy: getActor().name, createdAt: nowISO() });
      await logActivity("invited", "users", id, `Invited ${id} as ${label.role(role)}`);
      return true;
    }, "Invitation created");
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invite user"
      description="They sign in with Google, or create a password with this exact email, and get the access you set here."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy} disabled={!/^\S+@\S+\.\S+$/.test(email)}>
            Create invitation
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Email" required className="col-span-2">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </Field>
        <Field label="Full name">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Role">
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)} options={ROLES.map((r) => ({ value: r.value, label: r.label }))} />
        </Field>
        <p className="col-span-2 text-xs text-slate-500">{ROLES.find((r) => r.value === role)?.description}</p>
        <Field label="Entity access" className="col-span-2">
          <EntityChecks value={entityIds} onChange={setEntityIds} />
        </Field>
      </div>
    </Modal>
  );
}

function EditUserModal({ user, onClose }: { user: AppUser | null; onClose: () => void }) {
  const { run } = useFeedback();
  const { profile } = useAuth();
  const [role, setRole] = useState<Role>("viewer");
  const [entityIds, setEntityIds] = useState<string[]>([]);
  const [active, setActive] = useState(true);
  const [name, setName] = useState("");
  useEffect(() => {
    if (user) {
      setRole(user.role);
      setEntityIds(user.entityIds || []);
      setActive(user.active);
      setName(user.name);
    }
  }, [user]);
  if (!user) return null;
  const self = user.id === profile?.id;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit ${user.name}`}
      description={user.email}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={async () => {
              const ok = await run(async () => {
                await updateRecord("users", user.id, { role, entityIds, active, name }, `Updated user ${user.email}: ${label.role(role)}, ${active ? "active" : "deactivated"}`);
                return true;
              }, "User updated");
              if (ok) onClose();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Role" hint={self ? "You can't change your own role" : undefined}>
          <Select value={role} disabled={self} onChange={(e) => setRole(e.target.value as Role)} options={ROLES.map((r) => ({ value: r.value, label: r.label }))} />
        </Field>
        <Field label="Entity access" className="col-span-2">
          <EntityChecks value={entityIds} onChange={setEntityIds} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" disabled={self} checked={active} onChange={(e) => setActive(e.target.checked)} /> Active (can sign in)
        </label>
      </div>
    </Modal>
  );
}

export default function UsersPage() {
  const { users, invites, maps } = useData();
  const { can } = useAuth();
  const { run, confirm } = useFeedback();
  const [invite, setInvite] = useState(false);
  const [edit, setEdit] = useState<AppUser | null>(null);
  if (!can("manageUsers")) return <Empty title="Administrators only" description="Ask an administrator to change user access." />;
  const appUrl = typeof window !== "undefined" ? `${window.location.origin}${basePath()}/` : "";
  const scope = (ids: string[]) => (ids.length ? ids.map((i) => maps.entity.get(i)?.shortCode).filter(Boolean).join(", ") : "All entities");
  return (
    <div>
      <PageHeader
        title="User Management"
        description={`${users.length} user(s) · share the app link ${appUrl} with invited people`}
        actions={
          <Button onClick={() => setInvite(true)}>
            <MailPlus className="h-4 w-4" /> Invite user
          </Button>
        }
      />
      <Card className="mb-4">
        <CardHeader title="Users" />
        <Table>
          <thead>
            <tr>
              <Th>Name</Th>
              <Th>Email</Th>
              <Th>Role</Th>
              <Th>Entity access</Th>
              <Th>Last sign-in</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <Td className="font-medium text-slate-800">{u.name}</Td>
                <Td className="text-xs">{u.email}</Td>
                <Td>
                  <Badge tone={u.role === "admin" ? "blue" : "grey"}>{label.role(u.role)}</Badge>
                </Td>
                <Td className="text-xs">{scope(u.entityIds || [])}</Td>
                <Td className="text-xs">{fmtDateTime(u.lastLoginAt)}</Td>
                <Td>
                  <Badge tone={u.active ? "green" : "grey"}>{u.active ? "Active" : "Deactivated"}</Badge>
                </Td>
                <Td>
                  <Button size="icon" variant="ghost" onClick={() => setEdit(u)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Card>
        <CardHeader title="Pending invitations" subtitle="Removed automatically when the person signs in for the first time" />
        {invites.length === 0 ? (
          <p className="px-5 py-4 text-sm text-slate-500">No pending invitations.</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Email</Th>
                <Th>Name</Th>
                <Th>Role</Th>
                <Th>Entity access</Th>
                <Th>Invited</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {invites.map((i) => (
                <tr key={i.id}>
                  <Td>{i.email}</Td>
                  <Td>{i.name}</Td>
                  <Td>{label.role(i.role)}</Td>
                  <Td className="text-xs">{scope(i.entityIds || [])}</Td>
                  <Td className="text-xs">
                    {fmtDateTime(i.createdAt)} · {i.invitedBy}
                  </Td>
                  <Td>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={async () => {
                        if (await confirm({ title: `Revoke invitation for ${i.email}?`, danger: true, confirmLabel: "Revoke" }))
                          run(async () => {
                            await deleteDoc(doc(fb().db, "invites", i.id));
                            await logActivity("revoked", "users", i.id, `Revoked invitation for ${i.email}`);
                          }, "Invitation revoked");
                      }}
                    >
                      <Trash2 className="h-4 w-4 text-slate-400" />
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Card className="mt-4 p-5">
        <p className="mb-2 text-sm font-semibold text-slate-800">What each role can do</p>
        <ul className="space-y-1 text-sm text-slate-600">
          {ROLES.map((r) => (
            <li key={r.value}>
              <b className="text-slate-800">{r.label}:</b> {r.description}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-slate-500">Entity access limits which entities' expenses, payments, documents and accounts the user can see. These rules are enforced on the server, not just hidden in the screen.</p>
      </Card>
      <InviteModal open={invite} onClose={() => setInvite(false)} />
      <EditUserModal user={edit} onClose={() => setEdit(null)} />
    </div>
  );
}
