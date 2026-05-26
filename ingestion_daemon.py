import argparse
import logging
import time
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

from ingestion_pipeline import ClaimsIngestionPipeline

LOGGER = logging.getLogger("claims_rag.ingestion_daemon")


def _configure_logging() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s - %(message)s",
    )


def main() -> None:
    _configure_logging()

    parser = argparse.ArgumentParser(description="Watch a directory and ingest new claims CSV files.")
    parser.add_argument("--watch_dir", default="./data")
    parser.add_argument("--poll_interval", type=float, default=2.0)
    args = parser.parse_args()

    watch_dir = Path(args.watch_dir)
    pipeline = ClaimsIngestionPipeline(watch_dir)

    try:
        from watchdog.events import FileSystemEventHandler
        from watchdog.observers import Observer
    except Exception as e:  # pragma: no cover - optional runtime dependency
        raise RuntimeError(
            "watchdog is required to run ingestion_daemon.py. Install dependencies with pip install -r requirements.txt"
        ) from e

    class Handler(FileSystemEventHandler):
        def on_created(self, event):
            if event.is_directory:
                return
            path = Path(event.src_path)
            if path.suffix.lower() != ".csv":
                return
            if path.name == "denials.csv":
                return
            LOGGER.info("Detected new file: %s", path)
            try:
                result = pipeline.ingest_file(path)
                LOGGER.info("Ingestion complete: %s", result)
            except Exception as exc:
                LOGGER.exception("Failed ingestion for %s: %s", path, exc)

    observer = Observer()
    handler = Handler()
    observer.schedule(handler, str(watch_dir), recursive=False)
    observer.start()
    LOGGER.info("Watching %s for new CSV files...", watch_dir)

    try:
        while True:
            time.sleep(args.poll_interval)
    except KeyboardInterrupt:
        LOGGER.info("Stopping ingestion daemon...")
    finally:
        observer.stop()
        observer.join()


if __name__ == "__main__":
    main()
