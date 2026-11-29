export class ServiceError extends Error {
  constructor(
    public status: number,
    message: string,
    public safeToRetry = false,
  ) {
    super(message);
  }
}
