from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

Identifier = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9_-]{0,47}$")]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
BodyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1800)]
PageNumber = Annotated[int, Field(ge=1, le=200)]


class TextBlock(BaseModel):
    type: Literal["text"]
    title: ShortText
    text: BodyText


class FormulaBlock(BaseModel):
    type: Literal["formula"]
    title: ShortText
    latex: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=360)]
    text: BodyText


class Step(BaseModel):
    title: ShortText
    text: BodyText


class StepsBlock(BaseModel):
    type: Literal["steps"]
    title: ShortText
    steps: Annotated[list[Step], Field(min_length=2, max_length=8)]


class DiagramBlock(BaseModel):
    type: Literal["diagram"]
    title: ShortText
    layout: Literal["flow", "compare"]
    items: Annotated[list[Step], Field(min_length=2, max_length=6)]


Block = Annotated[TextBlock | FormulaBlock | StepsBlock | DiagramBlock, Field(discriminator="type")]


class Quiz(BaseModel):
    question: BodyText
    options: Annotated[list[ShortText], Field(min_length=2, max_length=5)]
    answer_index: Annotated[int, Field(ge=0)]
    explanation: BodyText

    @model_validator(mode="after")
    def valid_answer(self):
        if self.answer_index >= len(self.options) or len(set(self.options)) != len(self.options):
            raise ValueError("Quiz must have a valid answer and distinct options")
        return self


class SourceRef(BaseModel):
    material_id: Identifier
    page: PageNumber


class Node(BaseModel):
    id: Identifier
    title: ShortText
    summary: BodyText
    source_pages: Annotated[list[PageNumber], Field(max_length=12)] = Field(default_factory=list)
    source_refs: Annotated[list[SourceRef], Field(max_length=12)] = Field(default_factory=list)
    blocks: Annotated[list[Block], Field(min_length=1, max_length=6)]
    quiz: Quiz | None = None

    @model_validator(mode="after")
    def valid_sources(self):
        if not self.source_pages and not self.source_refs:
            raise ValueError("Node must cite at least one source page")
        return self


class Region(BaseModel):
    id: Identifier
    title: ShortText
    summary: BodyText
    nodes: Annotated[list[Node], Field(min_length=1, max_length=6)]


class Edge(BaseModel):
    source: Identifier
    target: Identifier
    label: ShortText


class ProjectDefinition(BaseModel):
    title: ShortText
    description: BodyText
    regions: Annotated[list[Region], Field(min_length=1, max_length=7)]
    edges: Annotated[list[Edge], Field(max_length=70)] = Field(default_factory=list)

    @model_validator(mode="after")
    def valid_graph(self):
        region_ids = {region.id for region in self.regions}
        if len(region_ids) != len(self.regions):
            raise ValueError("Region IDs must be unique")
        nodes = [node for region in self.regions for node in region.nodes]
        node_ids = {node.id for node in nodes}
        if len(node_ids) != len(nodes):
            raise ValueError("Node IDs must be unique")
        connections = set()
        for edge in self.edges:
            direction = (edge.source, edge.target)
            if edge.source not in node_ids or edge.target not in node_ids or edge.source == edge.target:
                raise ValueError("Edge must link two different existing nodes")
            if direction in connections:
                raise ValueError("Duplicate edge")
            connections.add(direction)
        return self


WorldDefinition = ProjectDefinition


class SourcePage(BaseModel):
    number: PageNumber
    text: str


class CitationRef(BaseModel):
    material_id: Identifier
    filename: str
    format: Literal["example", "pdf", "pptx"]
    page: PageNumber


class Answer(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=6000)]
    citations: Annotated[list[CitationRef], Field(max_length=10)] = Field(default_factory=list)


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2800)]


class CreateSessionRequest(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)] | None = None


class RenameSessionRequest(BaseModel):
    title: ShortText


class SendMessageRequest(BaseModel):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1500)]
    node_id: Identifier | None = None


class ProgressRequest(BaseModel):
    action: Literal["open", "mark", "answer"]
    option: Annotated[int, Field(ge=0, le=4)] | None = None
