import { useEffect, useRef, useState } from "react";
import { API_URL as API } from './api'

interface Artist {
  artist_id: number;
  artist_name: string;
  biography: string | null;
  country: string | null;
  website: string | null;
  artist_type: string;
}

interface ArtistForm {
  artist_name: string;
  biography: string;
  country: string;
  website: string;
  artist_type: string;
}

const emptyForm: ArtistForm = {
  artist_name: "",
  biography: "",
  country: "",
  website: "",
  artist_type: "BAND",
};

async function fetchArtistList(): Promise<Artist[]> {
  const response = await fetch(`${API}/artists/`);

  if (!response.ok) {
    throw new Error("Artist list could not be loaded.");
  }

  const data: unknown = await response.json();
  return Array.isArray(data) ? data as Artist[] : [];
}

function getToken() {
  return (
    localStorage.getItem("access_token") ||
    sessionStorage.getItem("access_token") ||
    ""
  );
}

export default function ArtistManagement() {
  const [artists, setArtists] = useState<Artist[]>([]);
  const [form, setForm] = useState<ArtistForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const formPanelRef = useRef<HTMLDivElement>(null);
  const artistNameRef = useRef<HTMLInputElement>(null);
  const initialFormRef = useRef<ArtistForm>({ ...emptyForm });

  useEffect(() => {
    if (!showForm) return;
    window.requestAnimationFrame(() => {
      formPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      artistNameRef.current?.focus({ preventScroll: true });
    });
  }, [showForm, editingId]);

  async function loadArtists() {
    try {
      const response = await fetch(`${API}/artists/`);

      if (!response.ok) {
        throw new Error("Artists could not be loaded.");
      }

      const data = await response.json();
      setArtists(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong while loading artists."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    void fetchArtistList()
      .then((data) => {
        if (active) setArtists(data);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to load artists."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  function handleInputChange(
    e: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >
  ) {
    const { name, value } = e.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  function openCreateForm() {
    setEditingId(null);
    setForm(emptyForm);
    initialFormRef.current = { ...emptyForm };
    setShowForm(true);
    setError("");
    setSuccess("");
  }

  function openEditForm(artist: Artist) {
    setEditingId(artist.artist_id);

    const values = {
      artist_name: artist.artist_name,
      biography: artist.biography || "",
      country: artist.country || "",
      website: artist.website || "",
      artist_type: artist.artist_type.toUpperCase(),
    };
    setForm(values);
    initialFormRef.current = { ...values };

    setShowForm(true);
    setError("");
    setSuccess("");
  }

  function closeForm() {
    if (JSON.stringify(form) !== JSON.stringify(initialFormRef.current) &&
      !window.confirm("Discard your unsaved artist changes?")) return;
    setShowForm(false);
    setEditingId(null);
    setForm({ ...emptyForm });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    setSaving(true);
    setError("");
    setSuccess("");

    const token = getToken();

    if (!token) {
      setError("Your session has expired. Please sign in again.");
      setSaving(false);
      return;
    }

    const payload = {
      artist_name: form.artist_name,
      biography: form.biography || null,
      country: form.country || null,
      website: form.website || null,
      artist_type: form.artist_type.toUpperCase(),
    };

    const url = editingId
      ? `${API}/artists/${editingId}`
      : `${API}/artists/`;

    const method = editingId ? "PUT" : "POST";

    try {
      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.detail || "The artist could not be saved."
        );
      }

      setSuccess(
        editingId
          ? "Artist updated."
          : "Artist added."
      );

      setShowForm(false);
      setForm(emptyForm);
      setEditingId(null);

      await loadArtists();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong while saving the artist."
      );
    } finally {
      setSaving(false);
    }
  }

  const filteredArtists = artists.filter((artist) => {
    const query = search.toLowerCase();

    return (
      artist.artist_name.toLowerCase().includes(query) ||
      (artist.country || "").toLowerCase().includes(query) ||
      artist.artist_type.toLowerCase().includes(query)
    );
  });

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-7xl px-6 py-10">

        <div className="mb-8 flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div>
            <p className="mb-2 text-sm font-semibold uppercase tracking-[0.25em] text-purple-400">
              Frequency Admin
            </p>

            <h1 className="text-3xl font-bold md:text-4xl">
              Artist Management
            </h1>

            <p className="mt-2 text-slate-400">
              Manage festival artists and performers.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateForm}
            className="rounded-xl bg-purple-600 px-6 py-3 font-semibold transition hover:bg-purple-500"
          >
            + Add New Artist
          </button>
        </div>

        <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">Total Artists</p>
            <p className="mt-2 text-3xl font-bold">
              {artists.length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">Bands</p>
            <p className="mt-2 text-3xl font-bold">
              {
                artists.filter(
                  (a) => a.artist_type.toUpperCase() === "BAND"
                ).length
              }
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">Solo Artists</p>
            <p className="mt-2 text-3xl font-bold">
              {
                artists.filter(
                  (a) => a.artist_type.toUpperCase() === "SOLO"
                ).length
              }
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-300">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-5 rounded-xl border border-green-500/30 bg-green-500/10 p-4 text-green-300">
            {success}
          </div>
        )}

        {showForm && (
          <div ref={formPanelRef} className="mb-8 rounded-2xl border border-slate-700 bg-slate-900 p-6">
            <div className="mb-6 flex items-center justify-between">
              <h2 className="text-xl font-bold">
                {editingId ? "Edit Artist" : "Add New Artist"}
              </h2>

              <button
                type="button"
                onClick={closeForm}
                aria-label="Close artist form"
                className="text-2xl text-slate-400 hover:text-white"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">

                <div>
                  <label htmlFor="artist_name" className="mb-2 block text-sm text-slate-300">
                    Artist Name <span className="text-purple-300">(required)</span>
                  </label>

                  <input
                    ref={artistNameRef}
                    required
                    id="artist_name"
                    minLength={2}
                    maxLength={150}
                    name="artist_name"
                    value={form.artist_name}
                    onChange={handleInputChange}
                    placeholder="Artist or band name"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label htmlFor="artist_type" className="mb-2 block text-sm text-slate-300">
                    Artist Type <span className="text-purple-300">(required)</span>
                  </label>

                  <select
                    required
                    id="artist_type"
                    name="artist_type"
                    value={form.artist_type}
                    onChange={handleInputChange}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-purple-500"
                  >
                    <option value="BAND">BAND</option>
                    <option value="SOLO">SOLO</option>
                    <option value="DJ">DJ</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="artist_country" className="mb-2 block text-sm text-slate-300">
                    Country <span className="text-slate-500">(optional)</span>
                  </label>

                  <input
                    id="artist_country"
                    name="country"
                    value={form.country}
                    onChange={handleInputChange}
                    placeholder="Country"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label htmlFor="artist_website" className="mb-2 block text-sm text-slate-300">
                    Website <span className="text-slate-500">(optional)</span>
                  </label>

                  <input
                    id="artist_website"
                    type="url"
                    name="website"
                    value={form.website}
                    onChange={handleInputChange}
                    placeholder="https://example.com"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-purple-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="artist_biography" className="mb-2 block text-sm text-slate-300">
                    Biography <span className="text-slate-500">(optional)</span>
                  </label>

                  <textarea
                    id="artist_biography"
                    name="biography"
                    value={form.biography}
                    onChange={handleInputChange}
                    rows={4}
                    placeholder="Write a short artist biography..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-purple-500"
                  />
                </div>

              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-purple-600 px-6 py-3 font-semibold hover:bg-purple-500 disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : editingId
                    ? "Save Changes"
                    : "Add Artist"}
                </button>

                <button
                  type="button"
                  onClick={closeForm}
                  className="rounded-xl border border-slate-700 px-6 py-3 font-semibold hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="mb-5">
          <input
            type="text"
            aria-label="Search artists"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search artists by name, country or type..."
            className="w-full rounded-xl border border-slate-800 bg-slate-900 px-5 py-4 outline-none focus:border-purple-500"
          />
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="border-b border-slate-800 px-6 py-5">
            <h2 className="text-lg font-bold">Artists</h2>

            <p className="mt-1 text-sm text-slate-400">
              {filteredArtists.length} artists found
            </p>
          </div>

          {loading ? (
            <div className="p-10 text-center text-slate-400">
              Loading artists...
            </div>
          ) : filteredArtists.length === 0 ? (
            <div className="p-10 text-center text-slate-400">
              No artists found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left">
                <thead className="bg-slate-950 text-sm text-slate-400">
                  <tr>
                    <th className="px-6 py-4">Artist</th>
                    <th className="px-6 py-4">Country</th>
                    <th className="px-6 py-4">Type</th>
                    <th className="px-6 py-4">Website</th>
                    <th className="px-6 py-4 text-right">Action</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredArtists.map((artist) => (
                    <tr
                      key={artist.artist_id}
                      className="border-t border-slate-800 transition hover:bg-slate-800/50"
                    >
                      <td className="px-6 py-4">
                        <div className="font-semibold">
                          {artist.artist_name}
                        </div>

                        <div className="mt-1 max-w-xs truncate text-xs text-slate-500">
                          {artist.biography || "No biography"}
                        </div>
                      </td>

                      <td className="px-6 py-4 text-slate-300">
                        {artist.country || "-"}
                      </td>

                      <td className="px-6 py-4">
                        <span className="rounded-full bg-purple-500/10 px-3 py-1 text-xs font-semibold text-purple-300">
                          {artist.artist_type}
                        </span>
                      </td>

                      <td className="px-6 py-4">
                        {artist.website ? (
                          <a
                            href={artist.website}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm text-purple-400 hover:underline"
                          >
                            Visit Website
                          </a>
                        ) : (
                          <span className="text-slate-500">-</span>
                        )}
                      </td>

                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => openEditForm(artist)}
                          className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold transition hover:border-purple-500 hover:bg-purple-500/10"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="mt-6 text-sm text-slate-500">
          Artist records are managed through the MusicFestivalDB database.
        </div>

      </div>
    </div>
  );
}
