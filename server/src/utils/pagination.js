export function parsePagination(query = {}, options = {}) {
  const defaultLimit = options.defaultLimit ?? 20;
  const maxLimit = options.maxLimit ?? 100;
  const pageRaw = Number.parseInt(query.page, 10);
  const limitRaw = Number.parseInt(query.limit, 10);
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const limit = Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.min(limitRaw, maxLimit) : defaultLimit;
  const skip = (page - 1) * limit;

  const allowedSortBy = options.allowedSortBy ?? ['createdAt'];
  const defaultSortBy = options.defaultSortBy ?? 'createdAt';
  const sortBy = allowedSortBy.includes(query.sortBy) ? query.sortBy : defaultSortBy;
  const sortOrder = query.sortOrder === 'asc' ? 1 : query.sortOrder === 'desc' ? -1 : options.defaultSortOrder ?? -1;

  return { page, limit, skip, sort: { [sortBy]: sortOrder }, sortBy, sortOrder };
}

export function buildPaginationMeta(page, limit, total) {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
}

export function sendPaginated(res, data, page, limit, total, extra = {}) {
  return res.status(200).json({
    data,
    pagination: buildPaginationMeta(page, limit, total),
    ...extra,
  });
}
