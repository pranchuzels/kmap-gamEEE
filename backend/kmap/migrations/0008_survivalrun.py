import uuid

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("kmap", "0007_timeattackresult_reverse"),
    ]

    operations = [
        migrations.CreateModel(
            name="SurvivalRun",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("session_id", models.UUIDField(default=uuid.uuid4, editable=False, unique=True)),
                ("username", models.CharField(max_length=50)),
                ("questions_solved", models.PositiveIntegerField(default=0)),
                ("lives", models.PositiveSmallIntegerField(default=3)),
                ("question_id", models.PositiveIntegerField(default=0)),
                ("question", models.JSONField()),
                ("modes_left", models.JSONField(default=list)),
                ("expires_at", models.DateTimeField()),
                ("previous", models.JSONField(null=True)),
            ],
            options={
                "indexes": [models.Index(fields=["lives", "-questions_solved", "id"], name="survival_standings")],
            },
        ),
    ]
