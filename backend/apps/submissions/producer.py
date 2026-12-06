import json
import threading

from confluent_kafka import KafkaException, Producer
from django.conf import settings


class KafkaPublishError(Exception):
    pass


_producer = None
_producer_lock = threading.Lock()


def get_producer():
    global _producer

    if _producer is None:
        with _producer_lock:
            if _producer is None:
                _producer = Producer({
                    "bootstrap.servers": settings.KAFKA_BOOTSTRAP_SERVERS,
                    "client.id": "algostar-api",
                    "acks": "all",
                    "enable.idempotence": True,
                })

    return _producer


def publish_submission(event):
    producer = get_producer()
    delivery_errors = []

    def delivery_report(err, message):
        if err is not None:
            delivery_errors.append(str(err))

    try:
        producer.produce(
            topic=settings.KAFKA_SUBMISSIONS_TOPIC,
            key=event["submission_id"],
            value=json.dumps(event),
            on_delivery=delivery_report,
        )

        remaining = producer.flush(10)

    except (KafkaException, BufferError) as exc:
        raise KafkaPublishError(str(exc)) from exc

    if remaining:
        raise KafkaPublishError("Kafka delivery timed out")

    if delivery_errors:
        raise KafkaPublishError(delivery_errors[0])