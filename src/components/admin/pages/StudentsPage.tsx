'use client';

import { useEffect, useState, useCallback } from 'react';

interface Student {
  id: string;
  full_name: string;
  login_id: string;
  email: string | null;
  email_verified_at: string | null;
  is_active: boolean;
  created_at: string;
}

export default function StudentsPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/manage/students', {
        headers: { 'Cache-Control': 'no-store' },
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || 'Could not load students.');
      setStudents(Array.isArray(payload.students) ? payload.students : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load students.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function updateStudent(student: Student, isActive: boolean) {
    setError('');
    setUpdatingId(student.id);
    try {
      const res = await fetch(`/api/manage/students/${student.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: student.full_name, is_active: isActive }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || 'Could not update student.');
      setStudents((current) => current.map((item) =>
        item.id === student.id
          ? { ...item, is_active: payload.student?.is_active ?? isActive }
          : item
      ));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update student.');
    } finally {
      setUpdatingId(null);
    }
  }

  async function deleteStudent(student: Student) {
    const confirmed = window.confirm(
      `Permanently delete ${student.full_name}? This also permanently removes their assignments, test sessions, results, and feedback. This cannot be undone.`
    );
    if (!confirmed) return;

    setError('');
    setUpdatingId(student.id);
    try {
      const res = await fetch(`/api/manage/students/${student.id}`, { method: 'DELETE' });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || 'Could not delete student.');
      setStudents((current) => current.filter((item) => item.id !== student.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete student.');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Students</h1>
        <p className="mt-2 text-sm text-slate-600">
          Students create accounts themselves at{' '}
          <a href="/signup" className="font-medium text-blue-700 underline">/signup</a>{' '}
          and verify their email. After signup, assign courses from the Assignments page.
        </p>
      </header>

      <div className="rounded-lg border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
        Admin account creation, bulk creation, and PIN reset are retired. Students
        use email OTP and their own password; admins can review account status,
        activate or deactivate an account, and manage course assignments.
      </div>

      {error && (
        <div role="alert" className="rounded border border-red-100 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && <p className="text-sm text-slate-500">Loading students…</p>}

      {!loading && !error && students.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          No student profiles yet. Verified signups will appear here.
        </div>
      )}

      {!loading && students.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-slate-100 text-xs uppercase text-slate-600">
                <th className="border-b border-slate-200 p-3">Name</th>
                <th className="border-b border-slate-200 p-3">Username</th>
                <th className="border-b border-slate-200 p-3">Email</th>
                <th className="border-b border-slate-200 p-3">Status</th>
                <th className="border-b border-slate-200 p-3">Joined</th>
                <th className="border-b border-slate-200 p-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student) => {
                const updating = updatingId === student.id;
                return (
                  <tr key={student.id} className="bg-white">
                    <td className="border-b border-slate-100 p-3">{student.full_name}</td>
                    <td className="border-b border-slate-100 p-3 font-mono text-sm">{student.login_id}</td>
                    <td className="border-b border-slate-100 p-3 text-sm">
                      {student.email ? (
                        <div>
                          <div>{student.email}</div>
                          <div className={student.email_verified_at ? 'text-xs text-green-700' : 'text-xs text-amber-700'}>
                            {student.email_verified_at ? 'Verified' : 'Verification pending'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-amber-700">Legacy account needs OTP completion</span>
                      )}
                    </td>
                    <td className="border-b border-slate-100 p-3">
                      <span className={`rounded px-2 py-0.5 text-xs font-medium ${student.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        {student.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="border-b border-slate-100 p-3 text-sm">
                      {new Date(student.created_at).toLocaleDateString()}
                    </td>
                    <td className="border-b border-slate-100 p-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => void updateStudent(student, !student.is_active)}
                          className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                        >
                          {updating ? 'Saving…' : student.is_active ? 'Deactivate' : 'Reactivate'}
                        </button>
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => void deleteStudent(student)}
                          className="rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          Delete permanently
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-slate-500">
        Permanent deletion cascades to the student’s assignments, test sessions,
        results, and feedback. Deactivation preserves history and prevents sign-in.
      </p>
    </div>
  );
}
